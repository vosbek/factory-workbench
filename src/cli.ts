import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { demoCorpus, demoRun, demoTime } from "./core/demo";
import { discover, assess, garden } from "./core/discovery";
import {
  draftFactory,
  parseFactory,
  evaluate,
  factoryYaml,
} from "./core/factory";
import { importCorpus, importGitHubPulls, mergeCorpora } from "./core/imports";
import { exportBundle, landscape } from "./core/export";
import { RunSchema, safePath } from "./core/schema";
import { scanRepository } from "./scan";
import { stringify } from "yaml";

const [command, ...args] = process.argv.slice(2);
const read = (path: string) => {
  if (!path) throw new Error("Missing file argument; run with help");
  return readFile(path, "utf8");
};
const out = (value: unknown) =>
  process.stdout.write(
    typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n",
  );
try {
  if (command === "demo") {
    const target = resolve(args[0] ?? ".factory/demo");
    const f = draftFactory(discover(demoCorpus)[0]);
    await mkdir(target, { recursive: true });
    await writeFile(
      resolve(target, "corpus.json"),
      JSON.stringify(demoCorpus, null, 2),
    );
    await writeFile(resolve(target, "factory.yaml"), factoryYaml(f));
    const qualified = { ...f, status: "qualified" as const };
    await writeFile(
      resolve(target, "teaching-qualified.yaml"),
      factoryYaml(qualified),
    );
    await writeFile(
      resolve(target, "run.json"),
      JSON.stringify(await demoRun(qualified), null, 2),
    );
    out({ target, mode: "demo", evaluationTime: demoTime });
  } else if (command === "scan") out(await scanRepository(args[0] ?? "."));
  else if (command === "github-import")
    out(
      importGitHubPulls(
        JSON.parse(await read(args[0])),
        args[1] ?? "unknown",
        args[2] ?? "unknown",
      ),
    );
  else if (command === "merge")
    out(
      mergeCorpora(
        await Promise.all(
          args.map(async (path) => importCorpus(await read(path))),
        ),
      ),
    );
  else if (["discover", "assess", "garden", "landscape"].includes(command)) {
    const corpus = importCorpus(await read(args[0]));
    out(
      command === "discover"
        ? discover(corpus)
        : command === "assess"
          ? assess(corpus)
          : command === "garden"
            ? garden(corpus)
            : stringify(landscape(corpus)),
    );
  } else if (command === "draft") {
    const candidates = discover(importCorpus(await read(args[0])));
    const c = args[1]
      ? candidates.find((x) => x.id === args[1])
      : candidates[0];
    if (!c)
      throw new Error(
        "No matching candidate. Import classified work observations first.",
      );
    out(factoryYaml(draftFactory(c)));
  } else if (command === "validate") {
    const f = parseFactory(await read(args[0]));
    out({ valid: true, id: f.id, status: f.status });
  } else if (command === "evaluate") {
    const result = await evaluate(
      parseFactory(await read(args[0])),
      RunSchema.parse(JSON.parse(await read(args[1]))),
      args[2] ?? new Date().toISOString(),
    );
    out(result);
    if (result.status === "blocked") process.exitCode = 2;
  } else if (command === "export") {
    const corpus = importCorpus(await read(args[0])),
      factory = parseFactory(await read(args[1]));
    if (!args[2]) throw new Error("Provide an output directory");
    const target = resolve(args[2]),
      bundle = await exportBundle(corpus, factory);
    for (const [path, content] of Object.entries(bundle.files)) {
      if (!safePath(path)) throw new Error("Unsafe bundle path");
      const file = resolve(target, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, content, { flag: "wx" });
    }
    out({
      target,
      files: Object.keys(bundle.files),
      factoryDigest: bundle.factoryDigest,
    });
  } else {
    out(
      "Factory Workbench\n\n  demo [directory]\n  scan <repository>\n  github-import <prs.json> <repository> <team>\n  merge <corpus.json> [more-corpora.json ...]\n  discover|assess|garden|landscape <corpus.json>\n  draft <corpus.json> [candidate-id]\n  validate <factory.yaml>\n  evaluate <factory.yaml> <run.json> [ISO-time]\n  export <corpus.json> <factory.yaml> <new-directory>\n\nExit codes: 0 success, 1 invalid input, 2 blocked evaluation.\n",
    );
    if (command && command !== "help") process.exitCode = 1;
  }
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
