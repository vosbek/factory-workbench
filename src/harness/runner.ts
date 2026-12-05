import { mkdir, readFile, writeFile, cp, readdir } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { FactorySchema, type Run } from "../core/schema";
import { digest, evaluate, factoryYaml } from "../core/factory";
import { Journal, sha256 } from "../pilot/journal";
import type { PilotReport, PilotRun } from "../pilot/report";
import { writeArtifactPages } from "../pilot/artifact-pages";
import { renderReadable } from "../../public/readable.js";
import { TaskSchema, type HarnessAdapter } from "./contracts";
import { inventory, changedPaths, applyProposal } from "./snapshot";
import { command, requireSuccess } from "./process";
import type { Verifier } from "./verification";

const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
export interface RunOptions {
  root: string;
  adapter: HarnessAdapter;
  verifier: Verifier;
  verifierSource?: string;
  isolation: unknown;
  signal?: AbortSignal;
  publish?: boolean;
}
export async function runFactoryTask(raw: unknown, options: RunOptions) {
  const task = TaskSchema.parse(raw),
    root = resolve(options.root),
    source = resolve(root, task.source);
  const startedAt = new Date().toISOString(),
    sessionId =
      startedAt.replace(/[:.]/g, "-") + "-" + randomUUID().slice(0, 8);
  const work = join(root, ".factory/harness-runs", sessionId),
    output = join(work, "records");
  await mkdir(output, { recursive: true });
  const journal = await Journal.create(join(output, "events.jsonl"));
  const artifacts: PilotReport["artifacts"] = [];
  let attempt = 0,
    invocations = 0;
  type Stage =
    "collect" | "intent" | "impact" | "implement" | "verify" | "handoff";
  let activeStage: Stage = "collect";
  const emit = (
    stage: "collect" | "intent" | "impact" | "implement" | "verify" | "handoff",
    type: string,
    summary: string,
    details: Record<string, unknown> = {},
  ) => {
    activeStage = stage;
    return journal.append({
      runId: task.id,
      attempt,
      loop: attempt > 1 ? "repair" : attempt === 0 ? "collection" : "delivery",
      stage,
      type,
      summary,
      details,
    });
  };
  async function save(path: string, value: unknown, text = false) {
    const bytes = text ? String(value) : json(value);
    await mkdir(dirname(join(output, path)), { recursive: true });
    await writeFile(join(output, path), bytes, { flag: "wx" });
    const artifact = {
      path,
      sha256: sha256(bytes),
      bytes: Buffer.byteLength(bytes),
    };
    artifacts.push(artifact);
    return artifact;
  }
  const factory = FactorySchema.parse({
    version: 1,
    id: task.id,
    name: task.title,
    purpose: task.instruction,
    owner: "repository-owner",
    status: "qualified",
    evidenceRefs: [],
    fence: {
      repositories: [task.repository],
      allowedPathPrefixes: task.allowedFiles,
      deniedPathPrefixes: [".git/", ".github/", "package.json", "test/"],
      maxFiles: task.allowedFiles.length,
      maxAttempts: task.maxAttempts,
      maxEvidenceAgeHours: 24,
      producers: ["factory-controller", "container-verifier"],
      reviewers: ["repository-owner"],
    },
    stages: [
      {
        id: "intent",
        name: "Capture intent",
        component: "capture-intent",
        owner: "factory-controller",
        instruction: "Retain the requested behavior and acceptance recipe.",
        checks: ["intent"],
      },
      {
        id: "impact",
        name: "Map impact",
        component: "analyze-impact",
        owner: "factory-controller",
        instruction:
          "Bind to the pinned source inventory; no comprehensive architecture claim.",
        checks: ["architecture"],
      },
      {
        id: "implement",
        name: "Implement within fence",
        component: "implement",
        owner: options.adapter.name,
        instruction: "Validate proposed file replacements and syntax.",
        checks: ["static"],
      },
      {
        id: "verify",
        name: "Verify behavior",
        component: "verify",
        owner: "container-verifier",
        instruction:
          "Run the controller-owned contract, unit and property verifier.",
        checks: ["unit", "contract", "property"],
      },
      {
        id: "handoff",
        name: "Owner review",
        component: "human-review",
        owner: "repository-owner",
        instruction:
          "Require authenticated owner review in the integrating host.",
        checks: ["human"],
      },
    ],
  });
  const factoryDigest = await digest(factory);
  const run: PilotRun = {
    id: task.id,
    name: task.title,
    exercise: task.instruction,
    attempts: 0,
    outcome: "verification-failed",
    evaluations: [],
    checks: [],
  };
  let resultStatus = "blocked",
    reason = "",
    feedback: unknown;
  const git = async (args: string[], cwd: string) =>
    requireSuccess(await command("git", args, { cwd, signal: options.signal }));
  const baselineDir = join(work, "baseline");
  try {
    await emit(
      "collect",
      "session.started",
      "Started an actual coding CLI task",
      { provider: options.adapter.name, sourceCommit: task.revision },
    );
    await save("task.json", task);
    if (options.verifierSource)
      await save("verifier/harness-verifier.mjs", options.verifierSource, true);
    await save("isolation.json", options.isolation);
    await save("factory.yaml", factoryYaml(factory), true);
    const head = (await git(["rev-parse", "HEAD"], source)).trim();
    if (
      head !== task.revision ||
      (await git(["status", "--porcelain"], source)).trim()
    )
      throw new Error("Source checkout must be clean at the reviewed revision");
    await git(
      ["clone", "--no-hardlinks", "--no-checkout", "--", source, baselineDir],
      root,
    );
    await git(["checkout", "--detach", task.revision], baselineDir);
    await git(["remote", "remove", "origin"], baselineDir);
    const original = await inventory(baselineDir);
    for (const path of task.allowedFiles)
      if (!original[path]) throw new Error(`Editable file missing: ${path}`);
    await save("source-inventory.json", original);
    for (const path of task.allowedFiles)
      await save(
        `source/${path}`,
        await readFile(join(baselineDir, path), "utf8"),
        true,
      );
    await save(
      "source-license.txt",
      await readFile(join(baselineDir, "license"), "utf8"),
      true,
    );
    await emit(
      "verify",
      "baseline.started",
      "Started independent verification of unchanged source",
    );
    const baseline = await options.verifier.verify(baselineDir, options.signal);
    if (changedPaths(original, await inventory(baselineDir)).length)
      throw new Error("Verifier modified the baseline");
    await save("baseline.json", baseline);
    feedback = baseline.suite;
    await emit(
      "verify",
      "baseline.completed",
      "Checked the new acceptance contract before agent changes",
      {
        passed: baseline.suite.passed,
        failed: baseline.suite.failed,
        artifact: "baseline.json",
      },
    );
    if (
      baseline.syntax.termination !== "exited" ||
      baseline.syntax.exitCode !== 0
    )
      throw new Error("Baseline syntax check failed");
    if (!baseline.suite.failed)
      throw new Error(
        "Baseline already satisfies the requested contract; no change required",
      );
    let previous = baselineDir;
    for (attempt = 1; attempt <= task.maxAttempts; attempt++) {
      if (options.signal?.aborted) throw new Error("Run cancelled");
      const cwd = join(work, `attempt-${attempt}`),
        prefix = `runs/${task.id}/attempt-${attempt}`,
        evidence: Run["evidence"] = [];
      await cp(previous, cwd, {
        recursive: true,
        errorOnExist: true,
        force: false,
      });
      const before = await inventory(cwd);
      const metadata = await inventory(join(cwd, ".git"));
      const agentArtifacts = join(output, "harness", `attempt-${attempt}`);
      await mkdir(agentArtifacts, { recursive: true });
      await emit(
        "implement",
        "harness.started",
        `Started ${options.adapter.name} proposal`,
        { timeoutSeconds: task.agentTimeoutSeconds },
      );
      invocations++;
      const agent = await options.adapter.propose({
        task,
        attempt,
        cwd,
        artifacts: agentArtifacts,
        files: await Promise.all(
          task.allowedFiles.map(async (path) => ({
            path,
            sha256: before[path].sha256,
            content: await readFile(join(cwd, path), "utf8"),
          })),
        ),
        feedback,
        signal: options.signal,
      });
      const agentPath = `harness/attempt-${attempt}/command.json`;
      await save(agentPath, agent.command);
      for (const name of await readdir(agentArtifacts)) {
        const path = `harness/attempt-${attempt}/${name}`;
        if (artifacts.some((a) => a.path === path)) continue;
        const bytes = await readFile(join(output, path));
        artifacts.push({ path, sha256: sha256(bytes), bytes: bytes.length });
      }
      await emit(
        "implement",
        "harness.completed",
        `${options.adapter.name} ${agent.command.termination}`,
        {
          exitCode: agent.command.exitCode,
          termination: agent.command.termination,
          artifact: agentPath,
        },
      );
      for (const line of agent.command.stdout.split("\n").filter(Boolean)) {
        try {
          const native = JSON.parse(line);
          if (native && typeof native.type === "string")
            await emit(
              "implement",
              "harness.provider-event",
              `${options.adapter.name}: ${native.type}`,
              { native, capturedAfterProcessExit: true },
            );
        } catch {
          /* Non-JSON provider output remains in the unmodified command artifact. */
        }
      }
      if (
        changedPaths(before, await inventory(cwd)).length ||
        changedPaths(metadata, await inventory(join(cwd, ".git"))).length
      )
        throw new Error(
          "Harness changed the checkout directly; proposal boundary violated",
        );
      if (
        agent.error ||
        agent.command.termination !== "exited" ||
        agent.command.exitCode !== 0 ||
        !agent.proposal
      )
        throw new Error(agent.error ?? "Coding CLI failed");
      await save(`${prefix}/proposal.json`, agent.proposal);
      let applied;
      try {
        applied = await applyProposal(cwd, task, agent.proposal);
      } catch (error) {
        await emit("implement", "proposal.rejected", String(error));
        throw error;
      }
      const changed = changedPaths(original, applied.after);
      if (changed.some((path) => !task.allowedFiles.includes(path)))
        throw new Error("Actual snapshot diff exceeded the fence");
      const revision = await digest(applied.after);
      await save(`${prefix}/inventory.json`, applied.after);
      const patch = await git(
        [
          "diff",
          "--no-ext-diff",
          "--no-textconv",
          task.revision,
          "--",
          ...task.allowedFiles,
        ],
        cwd,
      );
      await save(`${prefix}/change.patch`, patch, true);
      for (const path of task.allowedFiles)
        await save(
          `${prefix}/files/${path}`,
          await readFile(join(cwd, path), "utf8"),
          true,
        );
      await emit(
        "implement",
        "proposal.applied",
        "Applied a validated proposal to an isolated checkout",
        { changedFiles: changed, revision, artifact: `${prefix}/change.patch` },
      );
      await emit(
        "verify",
        "verification.started",
        "Started independent container verification",
      );
      const verified = await options.verifier.verify(cwd, options.signal);
      if (changedPaths(applied.after, await inventory(cwd)).length)
        throw new Error("Verifier modified the candidate");
      const syntaxArtifact = await save(
          `${prefix}/syntax.json`,
          verified.syntax,
        ),
        behaviorArtifact = await save(
          `${prefix}/behavior.json`,
          verified.behavior,
        );
      const intentArtifact = artifacts.find((a) => a.path === "task.json")!,
        impactArtifact = artifacts.find(
          (a) => a.path === "source-inventory.json",
        )!;
      function record(
        stage: string,
        kind: Run["evidence"][number]["kind"],
        passed: boolean,
        artifact: typeof syntaxArtifact,
        summary: string,
      ) {
        evidence.push({
          id: `${task.id}-${attempt}-${kind}`,
          stage,
          kind,
          result: passed ? "pass" : "fail",
          revision,
          factoryDigest,
          producer:
            stage === "verify" ? "container-verifier" : "factory-controller",
          recordedAt: new Date().toISOString(),
          artifact: artifact.path,
          artifactDigest: artifact.sha256,
          summary,
        });
      }
      record(
        "intent",
        "intent",
        true,
        intentArtifact,
        "Recorded task specification; not a product-owner approval.",
      );
      record(
        "impact",
        "architecture",
        true,
        impactArtifact,
        "Pinned source inventory and bounded file scope; not comprehensive architecture analysis.",
      );
      record(
        "implement",
        "static",
        verified.syntax.termination === "exited" &&
          verified.syntax.exitCode === 0,
        syntaxArtifact,
        "Independent Node syntax check.",
      );
      for (const kind of ["unit", "contract", "property"] as const)
        record(
          "verify",
          kind,
          verified.suite.cases
            .filter((c) => c.kind === kind)
            .every((c) => c.passed),
          behaviorArtifact,
          "Controller-owned checks ran in a network-disabled read-only container.",
        );
      const input: Run = {
        id: `${task.id}-${attempt}`,
        factoryDigest,
        revision,
        repository: task.repository,
        author: options.adapter.name,
        attempt,
        changedFiles: changed,
        evidence,
      };
      const evaluation = await evaluate(
        factory,
        input,
        new Date().toISOString(),
      );
      await save(`${prefix}/run.json`, input);
      await save(`${prefix}/evaluation.json`, evaluation);
      run.evaluations.push(evaluation);
      run.attempts = attempt;
      run.checks.push(
        {
          runId: task.id,
          attempt,
          kind: "static",
          exitCode: verified.syntax.exitCode ?? 1,
          durationMs: verified.syntax.durationMs,
          artifact: syntaxArtifact.path,
        },
        {
          runId: task.id,
          attempt,
          kind: "behavior",
          exitCode: verified.behavior.exitCode ?? 1,
          durationMs: verified.behavior.durationMs,
          artifact: behaviorArtifact.path,
          tests: verified.suite.cases,
        },
      );
      await emit(
        "verify",
        "verification.completed",
        "Recorded independent verification and gate evaluation",
        {
          passed: verified.suite.passed,
          failed: verified.suite.failed,
          artifact: `${prefix}/evaluation.json`,
          revision,
        },
      );
      const technicalPass =
        evaluation.fence.every((c) => c.status === "pass") &&
        evaluation.stages
          .filter((s) => s.id !== "handoff")
          .every((s) => s.status === "pass");
      if (technicalPass) {
        resultStatus = "awaiting-owner";
        run.outcome = "awaiting-owner";
        await emit(
          "handoff",
          "owner.pending",
          "Technical checks passed; owner evidence is still required",
        );
        break;
      }
      feedback = verified.suite;
      previous = cwd;
      if (attempt < task.maxAttempts)
        await emit(
          "verify",
          "retry.scheduled",
          "Verification failed; next attempt receives the recorded failures",
          { nextAttempt: attempt + 1 },
        );
      else {
        resultStatus = "exhausted";
        await emit(
          "verify",
          "budget.exhausted",
          "Attempt budget exhausted; no handoff",
        );
        break;
      }
    }
  } catch (error) {
    reason = error instanceof Error ? error.message : String(error);
    resultStatus = options.signal?.aborted ? "cancelled" : "blocked";
    await emit(activeStage, "session.stopped", reason);
  }
  await emit(activeStage, "session.completed", "Factory controller stopped", {
    status: resultStatus,
    reason,
  });
  const rawJournal = await readFile(journal.path);
  artifacts.push({
    path: "events.jsonl",
    sha256: sha256(rawJournal),
    bytes: rawJournal.length,
  });
  const report: PilotReport = {
    sessionId,
    startedAt,
    finishedAt: new Date().toISOString(),
    repository: task.repository,
    commit: task.revision,
    sourceUrl: `https://github.com/${task.repository}/tree/${task.revision}`,
    factoryDigest,
    events: journal.events,
    runs: run.attempts ? [run] : [],
    integrity: {
      events: journal.events.length,
      head: journal.events.at(-1)!.hash,
    },
    artifacts,
    execution: {
      invocations,
      mode: "coding-cli",
      provider: options.adapter.name,
      status: resultStatus,
      reason,
      baseline: "baseline.json",
    },
  };
  await writeFile(join(output, "report.json"), json(report), { flag: "wx" });
  await writeFile(
    join(output, "manifest.json"),
    json({
      sessionId,
      chainHead: report.integrity.head,
      artifacts,
      derivedExportsExcluded: [
        "report.json",
        "index.html",
        "manifest.json",
        "views/",
      ],
    }),
    { flag: "wx" },
  );
  await writeArtifactPages(output, report);
  await writeFile(
    join(output, "index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Coding CLI execution</title><link rel="stylesheet" href="/product-tokens.css"><link rel="stylesheet" href="/pilot-report.css"><link rel="stylesheet" href="/readable.css"></head><body><main><a href="/pilot.html?source=agent">Open run workspace</a><h1>Coding CLI execution</h1>${renderReadable({ task: task.title, provider: options.adapter.name, status: resultStatus, reason, attempts: run.attempts, scope: "Container-isolated checks; no upstream suite, owner approval, merge or deployment." })}<p><a href="views/baseline.json.html">Baseline verification</a> · <a href="views/report.json.html">Complete recorded details</a> · <a href="events.jsonl" download>Event journal</a></p></main></body></html>`,
    { flag: "wx" },
  );
  if (options.publish) {
    const publicDir = join(root, "public/pilots", sessionId);
    await cp(output, publicDir, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
    if (run.attempts)
      await writeFile(
        join(root, "public/agent-latest.json"),
        json({ sessionId, report: `/pilots/${sessionId}/report.json` }),
      );
  }
  return {
    sessionId,
    status: resultStatus,
    reason,
    attempts: run.attempts,
    output,
    report,
  };
}
