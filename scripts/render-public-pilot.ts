import { readFile, writeFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseFactory, digest } from "../src/core/factory";
import { verifyJournal, sha256 } from "../src/pilot/journal";
import { renderPilot, type PilotReport } from "../src/pilot/report";
import { buildTransitions } from "../src/pilot/transitions";
import type { Run } from "../src/core/schema";
import { writeArtifactPages } from "../src/pilot/artifact-pages";

// Presentation-only rebuild. Never rewrite recorded data, artifacts, or journals.
const root = resolve(import.meta.dirname, "..", "public");
const latest = JSON.parse(
  await readFile(join(root, "pilot-latest.json"), "utf8"),
) as { sessionId: string };
for (const entry of await readdir(join(root, "pilots"), {
  withFileTypes: true,
})) {
  if (!entry.isDirectory()) continue;
  const folder = join(root, "pilots", entry.name);
  let report: PilotReport;
  try {
    report = JSON.parse(await readFile(join(folder, "report.json"), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
    throw error;
  }
  const factory = parseFactory(
    await readFile(join(folder, "factory.yaml"), "utf8"),
  );
  const journal = verifyJournal(
    await readFile(join(folder, "events.jsonl"), "utf8"),
  );
  if (
    journal.head !== report.integrity.head ||
    journal.events !== report.integrity.events ||
    (await digest(factory)) !== report.factoryDigest
  )
    throw new Error("Recorded data failed integrity verification");
  for (const artifact of report.artifacts)
    if (sha256(await readFile(join(folder, artifact.path))) !== artifact.sha256)
      throw new Error(`Artifact changed: ${artifact.path}`);
  if (report.execution) {
    await writeArtifactPages(folder, report);
    console.log(
      `Verified CLI session ${entry.name}; retained its execution-specific report.`,
    );
    continue;
  }
  const inputs: Run[] = await Promise.all(
    report.runs.flatMap((run) =>
      run.evaluations.map(async (_, index) =>
        JSON.parse(
          await readFile(
            join(folder, `runs/${run.id}/attempt-${index + 1}/run.json`),
            "utf8",
          ),
        ),
      ),
    ),
  );
  await writeArtifactPages(folder, report);
  const html = renderPilot(
    report,
    factory,
    await buildTransitions(factory, report, inputs),
  );
  await writeFile(join(folder, "index.html"), html);
  if (entry.name === latest.sessionId)
    await writeFile(
      join(root, "pilot-report.html"),
      html.replace("<head>", `<head><base href="/pilots/${entry.name}/">`),
    );
  console.log(`Rendered ${entry.name}; source data and evidence unchanged.`);
}
