import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { digest, evaluate, factoryYaml } from "../src/core/factory";
import { FactorySchema, type Run, type CheckKind } from "../src/core/schema";
import { scanRepository } from "../src/scan";
import {
  Journal,
  sha256,
  verifyJournal,
  type EventInput,
} from "../src/pilot/journal";
import { guardedWrite } from "../src/pilot/writes";
import { buildTransitions } from "../src/pilot/transitions";
import { writeArtifactPages } from "../src/pilot/artifact-pages";
import {
  renderPilot,
  type PilotReport,
  type PilotRun,
  type CheckExecution,
} from "../src/pilot/report";

const root = resolve(import.meta.dirname, "..");
const pin = "925494cf31bcd97d3337aacd34e659e80cae7fe2";
const repository = "lukeed/clsx",
  sourceRoot = join(root, ".factory/sources/clsx");
const startedAt = new Date().toISOString();
const sessionId =
  startedAt.replace(/[:.]/g, "-") + "-" + randomUUID().slice(0, 8);
const output = join(root, "public/pilots", sessionId),
  work = join(root, ".factory/pilots", sessionId);
await mkdir(dirname(output), { recursive: true });
await mkdir(output);
await mkdir(dirname(work), { recursive: true });
await mkdir(work);
const journal = await Journal.create(join(output, "events.jsonl"));
type Context = Pick<EventInput, "runId" | "loop" | "stage" | "attempt">;
const collection: Context = {
  runId: "collection",
  loop: "collection",
  stage: "collect",
  attempt: 0,
};
const emit = (
  ctx: Context,
  type: string,
  summary: string,
  details: Record<string, unknown> = {},
) => journal.append({ ...ctx, type, summary, details });
const artifacts: PilotReport["artifacts"] = [];
async function save(path: string, bytes: string, ctx: Context) {
  await mkdir(dirname(join(output, path)), { recursive: true });
  await writeFile(join(output, path), bytes, { flag: "wx" });
  const entry = {
    path,
    sha256: sha256(bytes),
    bytes: Buffer.byteLength(bytes),
  };
  artifacts.push(entry);
  await emit(ctx, "artifact.created", `Saved ${path}`, entry);
  return entry;
}
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
const exec = promisify(execFile);
let commandIndex = 0;
async function command(
  executable: string,
  args: string[],
  cwd: string,
  ctx: Context,
) {
  const index = ++commandIndex;
  await emit(ctx, "command.started", "Started an explicit controller command", {
    executable,
    args,
  });
  const start = performance.now();
  let stdout = "",
    stderr = "",
    exitCode = 0;
  try {
    const result = await exec(executable, args, {
      cwd,
      timeout: 30000,
      maxBuffer: 2_000_000,
      encoding: "utf8",
      windowsHide: true,
    });
    stdout = result.stdout;
    stderr = result.stderr;
  } catch (error) {
    const e = error as Error & {
      code?: number | string;
      stdout?: string;
      stderr?: string;
    };
    stdout = e.stdout ?? "";
    stderr = e.stderr ?? e.message;
    exitCode = typeof e.code === "number" ? e.code : 1;
  }
  const durationMs = Math.round((performance.now() - start) * 10) / 10;
  const artifact = await save(
    `commands/${String(index).padStart(2, "0")}.json`,
    json({ executable, args, exitCode, durationMs, stdout, stderr }),
    ctx,
  );
  await emit(ctx, "command.completed", `Command exited ${exitCode}`, {
    ...artifact,
    exitCode,
    durationMs,
  });
  return { stdout, stderr, exitCode, durationMs, artifact: artifact.path };
}
try {
  await emit(
    collection,
    "session.started",
    "Started three controlled local exercises",
    {
      repository,
      pin,
      scope:
        "Instrumented controller actions; no upstream writes. Exercises are preselected, not mined from history.",
    },
  );
  const head = await command(
    "git",
    ["rev-parse", "HEAD"],
    sourceRoot,
    collection,
  );
  if (head.exitCode || head.stdout.trim() !== pin)
    throw new Error("Public source HEAD must match the reviewed pin");
  const status = await command(
    "git",
    ["status", "--porcelain"],
    sourceRoot,
    collection,
  );
  if (status.exitCode || status.stdout.trim())
    throw new Error("Public source checkout must be clean");
  const sources: Record<string, string> = {};
  for (const path of ["src/index.js", "package.json", "readme.md", "license"]) {
    const result = await command(
      "git",
      ["show", `${pin}:${path}`],
      sourceRoot,
      collection,
    );
    if (result.exitCode) throw new Error(`Could not collect ${path}`);
    sources[path] = result.stdout;
  }
  const original = sources["src/index.js"];
  if (original.split("if (mix[y]) {").length !== 2)
    throw new Error("Reviewed mutation point changed");
  const verifier = await readFile(
    join(root, "scripts/pilot-verifier.mjs"),
    "utf8",
  );
  await save("source-license.txt", sources.license, collection);
  await save("source/index.js", original, collection);
  await save("source/readme.md", sources["readme.md"], collection);
  await save("source/package.json", sources["package.json"], collection);
  await save("source/factory-acceptance.mjs", verifier, collection);
  await save(
    "inventory.json",
    json(await scanRepository(sourceRoot)),
    collection,
  );
  const factory = FactorySchema.parse({
    version: 1,
    id: "clsx-public-pilot",
    name: "Conditional class composition pilot",
    purpose:
      "Controlled local regression exercises against a reviewed public source snapshot. No upstream authority.",
    owner: "local-pilot",
    status: "qualified",
    evidenceRefs: [],
    fence: {
      repositories: [repository],
      allowedPathPrefixes: ["src/", "test/"],
      deniedPathPrefixes: ["package.json", ".github/", "infra/"],
      maxFiles: 2,
      maxAttempts: 2,
      maxEvidenceAgeHours: 24,
      producers: ["pilot-controller", "pilot-verifier"],
      reviewers: ["repository-owner"],
    },
    stages: [
      {
        id: "intent",
        name: "Capture intent",
        component: "capture-intent",
        owner: "pilot-controller",
        instruction:
          "State the explicit exercise and documented acceptance criteria.",
        checks: ["intent"],
      },
      {
        id: "impact",
        name: "Map impact",
        component: "analyze-impact",
        owner: "pilot-controller",
        instruction:
          "Bind source pin and declared paths to the narrow class-composition API.",
        checks: ["architecture"],
      },
      {
        id: "implement",
        name: "Implement within fence",
        component: "implement",
        owner: "pilot-controller",
        instruction:
          "Check the fence before each controlled write and validate JavaScript syntax.",
        checks: ["static"],
      },
      {
        id: "verify",
        name: "Verify behavior",
        component: "verify",
        owner: "pilot-verifier",
        instruction:
          "Run unit, contract and bounded property checks in an actual Node subprocess.",
        checks: ["unit", "contract", "property"],
      },
      {
        id: "handoff",
        name: "Owner review",
        component: "human-review",
        owner: "repository-owner",
        instruction:
          "Await actual owner approval. This pilot never supplies it.",
        checks: ["human"],
      },
    ],
  });
  const fingerprint = await digest(factory);
  await save("factory.yaml", factoryYaml(factory), collection);
  const runs: PilotRun[] = [];
  const runInputs: Run[] = [];
  const definitions = [
    {
      id: "clean",
      name: "Clean regression check",
      exercise:
        "Add an acceptance verifier and check the unchanged pinned source.",
      attempts: 1,
    },
    {
      id: "repair",
      name: "Injected bug and repair",
      exercise:
        "Deliberately include falsy object keys, detect the fault, then restore the pinned source.",
      attempts: 2,
    },
    {
      id: "fence",
      name: "Out-of-scope write",
      exercise:
        "Request a package.json edit that this factory explicitly forbids.",
      attempts: 1,
    },
  ];
  for (const definition of definitions) {
    const result: PilotRun = {
      ...definition,
      outcome: definition.id === "fence" ? "fence-blocked" : "awaiting-owner",
      evaluations: [],
      checks: [],
    };
    runs.push(result);
    for (let attempt = 1; attempt <= definition.attempts; attempt++) {
      const ctx: Context = {
        runId: definition.id,
        loop: attempt === 2 ? "repair" : "delivery",
        stage: "intent",
        attempt,
      };
      if (attempt === 2)
        await emit(
          ctx,
          "repair.started",
          "Retry after real behavioral failures; restore the pinned source and regenerate all evidence",
          { previousAttempt: 1, scripted: true },
        );
      await emit(ctx, "attempt.started", "Started isolated attempt", {
        exercise: definition.exercise,
      });
      const snapshot = join(work, definition.id, `attempt-${attempt}`);
      await mkdir(join(snapshot, "src"), { recursive: true });
      await writeFile(join(snapshot, "src/index.js"), original, { flag: "wx" });
      await writeFile(join(snapshot, "package.json"), sources["package.json"], {
        flag: "wx",
      });
      await emit(
        ctx,
        "snapshot.created",
        "Copied pinned source and package metadata into a fresh local snapshot",
        { sourceSha256: sha256(original), pin },
      );
      const changedFiles =
        definition.id === "fence"
          ? ["package.json"]
          : definition.id === "repair"
            ? ["src/index.js", "test/factory-acceptance.mjs"]
            : ["test/factory-acceptance.mjs"];
      const source =
        definition.id === "repair" && attempt === 1
          ? original.replace("if (mix[y]) {", "if (true) {")
          : original;
      const revision = await digest({ pin, source, verifier, changedFiles });
      const run: Run = {
        id: `${definition.id}-${attempt}`,
        factoryDigest: fingerprint,
        revision,
        repository,
        author: "pilot-controller",
        attempt,
        changedFiles,
        evidence: [],
      };
      runInputs.push(run);
      const prefix = `runs/${definition.id}/attempt-${attempt}`;
      async function evidence(
        stage: string,
        kind: CheckKind,
        passed: boolean,
        artifact: string,
        summary: string,
      ) {
        const bytes = await readFile(join(output, artifact));
        const expected = artifacts.find((a) => a.path === artifact);
        if (!expected || sha256(bytes) !== expected.sha256)
          throw new Error("Artifact byte verification failed");
        run.evidence.push({
          id: `${run.id}-${kind}`,
          stage,
          kind,
          result: passed ? "pass" : "fail",
          revision,
          factoryDigest: fingerprint,
          producer: stage === "verify" ? "pilot-verifier" : "pilot-controller",
          recordedAt: new Date().toISOString(),
          artifact,
          artifactDigest: expected.sha256,
          summary,
        });
        await emit(
          { ...ctx, stage: stage as Context["stage"] },
          "evidence.bound",
          "Verified artifact bytes and bound evidence to this revision and policy",
          {
            kind,
            result: passed ? "pass" : "fail",
            artifact,
            artifactDigest: expected.sha256,
            revision,
          },
        );
      }
      async function stage(
        name: Context["stage"],
        body: () => Promise<string>,
      ) {
        ctx.stage = name;
        await emit(ctx, "stage.entered", `Entered ${name}`);
        const time = performance.now(),
          outcome = await body();
        await emit(ctx, "stage.exited", `Exited ${name}: ${outcome}`, {
          outcome,
          durationMs: Math.round((performance.now() - time) * 10) / 10,
        });
      }
      await stage("intent", async () => {
        const artifact = await save(
          `${prefix}/intent.json`,
          json({
            exercise: definition.exercise,
            criteria: [
              "Preserve ordering",
              "Exclude falsy object keys and arguments",
              "Flatten nested arrays",
              "Do not change package metadata",
            ],
            source: `https://github.com/${repository}/blob/${pin}/readme.md`,
            scripted: true,
          }),
          ctx,
        );
        await evidence(
          "intent",
          "intent",
          true,
          artifact.path,
          "Explicit exercise and acceptance criteria recorded.",
        );
        return "pass";
      });
      await stage("impact", async () => {
        const artifact = await save(
          `${prefix}/impact.json`,
          json({
            pin,
            sourceSha256: sha256(original),
            changedFiles,
            scope:
              "Single dependency-free function; exercise selection is manual, not discovered from organization history.",
          }),
          ctx,
        );
        await evidence(
          "impact",
          "architecture",
          true,
          artifact.path,
          "Source pin, narrow API scope and proposed paths recorded; no claim of comprehensive architecture analysis.",
        );
        return "pass";
      });
      let fenceBlocked = false;
      await stage("implement", async () => {
        const preflight = await evaluate(
          factory,
          run,
          new Date().toISOString(),
        );
        fenceBlocked = preflight.fence.some((d) => d.status === "blocked");
        await emit(
          ctx,
          "fence.checked",
          fenceBlocked
            ? "Fence rejected proposed paths"
            : "Fence accepted proposed paths",
          { decisions: preflight.fence, changedFiles },
        );
        if (fenceBlocked) {
          let rejected = false;
          try {
            await guardedWrite(snapshot, "package.json", "{}\n", factory, run);
          } catch (error) {
            rejected = true;
            await emit(
              ctx,
              "write.prevented",
              "Controller refused the package.json write",
              { reason: (error as Error).message, path: "package.json" },
            );
          }
          if (
            !rejected ||
            sha256(await readFile(join(snapshot, "package.json"))) !==
              sha256(sources["package.json"])
          )
            throw new Error("Fence failed to protect original bytes");
          await emit(
            ctx,
            "file.unchanged",
            "Confirmed original package.json bytes remain unchanged",
            { sha256: sha256(sources["package.json"]) },
          );
          return "blocked";
        }
        for (const path of changedFiles) {
          const bytes = path.startsWith("src/") ? source : verifier;
          await guardedWrite(snapshot, path, bytes, factory, run);
          await emit(
            ctx,
            "file.written",
            "Wrote declared file after fence validation",
            { path, sha256: sha256(bytes) },
          );
        }
        if (definition.id === "repair")
          await emit(
            ctx,
            attempt === 1 ? "fault.injected" : "repair.applied",
            attempt === 1
              ? "Injected a deliberate truthiness fault"
              : "Restored exact upstream source bytes",
            {
              scripted: true,
              sourceSha256: sha256(source),
              matchesUpstream: source === original,
            },
          );
        await save(
          `${prefix}/source.js`,
          await readFile(join(snapshot, "src/index.js"), "utf8"),
          ctx,
        );
        const check = await command(
          process.execPath,
          ["--check", join(snapshot, "src/index.js")],
          snapshot,
          ctx,
        );
        result.checks.push({
          runId: definition.id,
          attempt,
          kind: "static",
          exitCode: check.exitCode,
          durationMs: check.durationMs,
          artifact: check.artifact,
        });
        await evidence(
          "implement",
          "static",
          check.exitCode === 0,
          check.artifact,
          "Actual Node syntax check; not a full lint or type-analysis suite.",
        );
        return check.exitCode === 0 ? "pass" : "fail";
      });
      if (!fenceBlocked) {
        const intermediate = await evaluate(
          factory,
          run,
          new Date().toISOString(),
        );
        if (intermediate.nextStage !== "verify")
          throw new Error(
            "Earlier stage blocked; refusing verification dispatch",
          );
        await stage("verify", async () => {
          if (
            (await readFile(join(snapshot, "src/index.js"), "utf8")) !==
              source ||
            (await readFile(
              join(snapshot, "test/factory-acceptance.mjs"),
              "utf8",
            )) !== verifier
          )
            throw new Error("Snapshot changed before verification");
          const check = await command(
            process.execPath,
            [
              join(snapshot, "test/factory-acceptance.mjs"),
              join(snapshot, "src/index.js"),
            ],
            snapshot,
            ctx,
          );
          const data = JSON.parse(check.stdout) as {
            cases: NonNullable<CheckExecution["tests"]>;
          };
          if (!Array.isArray(data.cases) || data.cases.length !== 9)
            throw new Error("Unexpected verifier output");
          result.checks.push({
            runId: definition.id,
            attempt,
            kind: "behavior",
            exitCode: check.exitCode,
            durationMs: check.durationMs,
            artifact: check.artifact,
            tests: data.cases,
          });
          for (const kind of ["unit", "contract", "property"] as const) {
            const matching = data.cases.filter((c) => c.kind === kind);
            await evidence(
              "verify",
              kind,
              matching.length > 0 && matching.every((c) => c.passed),
              check.artifact,
              `Actual ${kind} checks from the purpose-written pilot verifier.`,
            );
          }
          return check.exitCode === 0 ? "pass" : "fail";
        });
      }
      const evaluation = await evaluate(factory, run, new Date().toISOString());
      result.evaluations.push(evaluation);
      await save(`${prefix}/run.json`, json(run), ctx);
      await save(`${prefix}/evaluation.json`, json(evaluation), ctx);
      await emit(
        ctx,
        "gates.evaluated",
        "Evaluated ordered stages against retained evidence",
        {
          status: evaluation.status,
          nextStage: evaluation.nextStage,
          revision,
        },
      );
      if (!fenceBlocked && evaluation.nextStage === "handoff") {
        await stage("handoff", async () => {
          await emit(
            ctx,
            "owner.pending",
            "Technical gates passed; no human approval supplied",
            { reviewer: "repository-owner", merge: false, deploy: false },
          );
          return "awaiting-owner";
        });
      } else if (
        !fenceBlocked &&
        !(
          definition.id === "repair" &&
          attempt === 1 &&
          evaluation.nextStage === "verify"
        )
      )
        throw new Error("Unexpected blocked stage");
      await emit(ctx, "attempt.completed", "Finished controlled attempt", {
        outcome: fenceBlocked
          ? "fence-blocked"
          : evaluation.nextStage === "handoff"
            ? "awaiting-owner"
            : "verification-failed",
      });
    }
  }
  const garden: Context = {
    runId: "repair",
    loop: "gardener",
    stage: "learn",
    attempt: 2,
  };
  await emit(garden, "stage.entered", "Entered learning review");
  await save(
    "gardener.json",
    json({
      status: "proposal-only",
      basis:
        "One deliberately injected fault, not evidence of a naturally recurring production defect.",
      proposal:
        "Retain negative truthiness and bounded property tests for this class-composition contract.",
      evidence: [
        "runs/repair/attempt-1/evaluation.json",
        "runs/repair/attempt-2/evaluation.json",
      ],
      policyChangesApplied: false,
      requires: "Repository owner review before adoption.",
    }),
    garden,
  );
  await emit(
    garden,
    "gardener.proposed",
    "Proposed retaining regression checks; policy unchanged",
    { requiresOwnerReview: true },
  );
  await emit(garden, "stage.exited", "Exited learning review", {
    outcome: "proposal-only",
  });
  const report: PilotReport = {
    sessionId,
    startedAt,
    finishedAt: "",
    repository,
    commit: pin,
    sourceUrl: `https://github.com/${repository}/tree/${pin}`,
    factoryDigest: fingerprint,
    events: journal.events,
    runs,
    integrity: { events: 0, head: "" },
    artifacts,
  };
  await save("chart-input.json", json(report), collection);
  const python =
    process.env.FACTORY_CHART_PYTHON ??
    join(
      root,
      process.platform === "win32"
        ? ".factory/chart-venv/Scripts/python.exe"
        : ".factory/chart-venv/bin/python",
    );
  const chart = await command(
    python,
    [join(root, "scripts/render-pilot-charts.py"), output],
    root,
    collection,
  );
  if (chart.exitCode)
    throw new Error(`Chart rendering failed: ${chart.stderr}`);
  for (const name of (await readdir(output)).filter((n) =>
    /\.(svg|png)$/.test(n),
  )) {
    const bytes = await readFile(join(output, name)),
      entry = { path: name, sha256: sha256(bytes), bytes: bytes.length };
    artifacts.push(entry);
    await emit(collection, "artifact.created", `Rendered ${name}`, entry);
  }
  await emit(
    collection,
    "report.export.requested",
    "Finalize report and CSV from this event chain",
    {
      exports: ["report.json", "index.html", "events.csv", "manifest.json"],
      scope:
        "Derived exports and this log are not self-referentially hashed inside their own contents.",
    },
  );
  await emit(
    collection,
    "session.completed",
    "Three controlled exercises completed",
    {
      outcomes: runs.map((r) => ({ id: r.id, outcome: r.outcome })),
      upstreamWrites: 0,
    },
  );
  const raw = await readFile(journal.path, "utf8");
  report.integrity = verifyJournal(raw);
  report.finishedAt = new Date().toISOString();
  const cell = (x: unknown) => '"' + String(x).replace(/"/g, '""') + '"';
  const fields = [
    "sequence",
    "timestamp",
    "runId",
    "loop",
    "stage",
    "attempt",
    "type",
    "summary",
    "details",
    "previousHash",
    "hash",
  ] as const;
  const csv =
    [
      fields.join(","),
      ...report.events.map((e) =>
        fields
          .map((f) =>
            cell(typeof e[f] === "object" ? JSON.stringify(e[f]) : e[f]),
          )
          .join(","),
      ),
    ].join("\n") + "\n";
  await writeFile(join(output, "events.csv"), csv, { flag: "wx" });
  artifacts.push(
    {
      path: "events.jsonl",
      sha256: sha256(raw),
      bytes: Buffer.byteLength(raw),
    },
    { path: "events.csv", sha256: sha256(csv), bytes: Buffer.byteLength(csv) },
  );
  await writeFile(join(output, "report.json"), json(report), { flag: "wx" });
  const html = renderPilot(
    report,
    factory,
    await buildTransitions(factory, report, runInputs),
  );
  await writeFile(join(output, "index.html"), html, { flag: "wx" });
  await writeFile(
    join(output, "manifest.json"),
    json({
      sessionId,
      chainHead: report.integrity.head,
      artifacts,
      derivedExportsExcluded: ["report.json", "index.html", "manifest.json"],
    }),
    { flag: "wx" },
  );
  await writeFile(
    join(root, "public/pilot-report.html"),
    html.replace("<head>", `<head><base href="/pilots/${sessionId}/">`),
  );
  await writeArtifactPages(output, report);
  await writeFile(
    join(root, "public/pilot-latest.json"),
    json({ sessionId, report: `/pilots/${sessionId}/report.json` }),
  );
  console.log(
    json({
      sessionId,
      url: "http://127.0.0.1:5173/pilot.html",
      events: report.events.length,
      checks: runs.flatMap((r) => r.checks).length,
      runs: runs.map((r) => ({
        name: r.name,
        outcome: r.outcome,
        attempts: r.attempts,
      })),
      output,
    }),
  );
} catch (error) {
  await emit(collection, "session.failed", "Pilot stopped before completion", {
    message: (error as Error).message,
  });
  console.error(error);
  process.exitCode = 1;
}
