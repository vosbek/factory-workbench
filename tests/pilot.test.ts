import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, mkdir, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  Journal,
  verifyJournal,
  sha256,
  type EventInput,
} from "../src/pilot/journal";
import { guardedWrite } from "../src/pilot/writes";
import { parseFactory, digest } from "../src/core/factory";
import type { Run } from "../src/core/schema";
import type { PilotReport } from "../src/pilot/report";
import { buildTransitions } from "../src/pilot/transitions";

const temporary: string[] = [];
async function temp() {
  const p = await mkdtemp(join(tmpdir(), "factory-pilot-"));
  temporary.push(p);
  return p;
}
afterEach(async () => {
  await Promise.all(
    temporary.splice(0).map((p) => rm(p, { recursive: true, force: true })),
  );
});
const input: EventInput = {
  runId: "test",
  loop: "delivery",
  stage: "verify",
  attempt: 1,
  type: "check.completed",
  summary: "Actual check result",
  details: { passed: false },
};
const latest = JSON.parse(
  await readFile(resolve("public/pilot-latest.json"), "utf8"),
) as { sessionId: string };
const folder = resolve("public/pilots", latest.sessionId);
const report = JSON.parse(
  await readFile(join(folder, "report.json"), "utf8"),
) as PilotReport;
const factory = parseFactory(
  await readFile(join(folder, "factory.yaml"), "utf8"),
);
const runInputs: Run[] = await Promise.all(
  report.runs.flatMap((run) =>
    run.evaluations.map(async (_, i) =>
      JSON.parse(
        await readFile(
          join(folder, `runs/${run.id}/attempt-${i + 1}/run.json`),
          "utf8",
        ),
      ),
    ),
  ),
);
const transitions = await buildTransitions(factory, report, runInputs);
describe("recorded states and hypothetical actions", () => {
  const snapshot = (key: string) => transitions.find((s) => s.key === key)!;
  const action = (key: string, id: string) =>
    snapshot(key).actions.find((a) => a.id === id)!;
  it("keeps successful verification distinct from missing human evidence", () => {
    expect(snapshot("clean-1").state).toBe("Awaiting human evidence");
    expect(action("clean-1", "accept").status).toBe("blocked");
    expect(action("clean-1", "accept").reason).toContain(
      "Missing human evidence",
    );
    expect(snapshot("repair-1").state).toBe("Blocked at verify");
    expect(snapshot("fence-1").state).toBe("Scope rejected");
  });
  it("permits only a conditional retry with cleared evidence, then enforces the attempt budget", () => {
    const first = action("repair-1", "retry"),
      last = action("repair-2", "retry");
    expect(first.status).toBe("conditional");
    expect(first.proposed?.attempt).toBe(2);
    expect(first.proposed?.evidenceCount).toBe(0);
    expect(first.evaluation?.status).toBe("blocked");
    expect(last.status).toBe("denied");
    expect(last.reason).toContain("limit 2");
  });
  it("rejects protected paths, but distinguishes a corrected proposal from permission to execute", () => {
    for (const s of transitions)
      expect(s.actions.find((a) => a.id === "protected-write")!.status).toBe(
        "denied",
      );
    expect(action("fence-1", "retry").status).toBe("denied");
    expect(action("fence-1", "rescope").status).toBe("conditional");
    expect(action("fence-1", "rescope").evaluation?.status).toBe("blocked");
  });
  it("blocks omitted verification and invalidated evidence without inventing release authority", () => {
    expect(action("clean-1", "skip-verify").status).toBe("blocked");
    expect(action("clean-1", "skip-verify").reason).toContain(
      "Missing unit evidence",
    );
    expect(action("clean-1", "stale-evidence").status).toBe("blocked");
    expect(action("clean-1", "stale-evidence").reason).toContain(
      "another revision/policy",
    );
    expect(action("clean-1", "release").status).toBe("unsupported");
    expect(action("clean-1", "release").evaluation).toBeUndefined();
  });
  it("is deterministic, preserves evidence and rejects a mismatched recorded evaluation", async () => {
    const before = JSON.stringify({ report, runInputs, factory });
    expect(await buildTransitions(factory, report, runInputs)).toEqual(
      transitions,
    );
    expect(JSON.stringify({ report, runInputs, factory })).toBe(before);
    const wrong = structuredClone(report);
    wrong.runs[0].evaluations[0].status = "ready-for-handoff";
    await expect(buildTransitions(factory, wrong, runInputs)).rejects.toThrow(
      "differs from replay",
    );
    await expect(buildTransitions(factory, report, [])).rejects.toThrow(
      "Missing recorded run input",
    );
  });
});

describe("durable event integrity", () => {
  it("serializes concurrent appends and refuses to overwrite an existing log", async () => {
    const path = join(await temp(), "events.jsonl"),
      journal = await Journal.create(path);
    await Promise.all(Array.from({ length: 20 }, () => journal.append(input)));
    expect(verifyJournal(await readFile(path, "utf8"))).toEqual({
      events: 20,
      head: journal.events.at(-1)!.hash,
    });
    await expect(Journal.create(path)).rejects.toThrow();
  });
  it("detects changed content, reordered events and an interrupted final write", async () => {
    const path = join(await temp(), "events.jsonl"),
      journal = await Journal.create(path);
    await journal.append(input);
    await journal.append({ ...input, stage: "handoff" });
    const raw = await readFile(path, "utf8");
    expect(() =>
      verifyJournal(raw.replace("Actual check result", "Fabricated result")),
    ).toThrow("integrity");
    expect(() =>
      verifyJournal(raw.trim().split("\n").reverse().join("\n") + "\n"),
    ).toThrow("integrity");
    expect(() => verifyJournal(raw.slice(0, -1))).toThrow("Truncated");
    // Removing a complete tail record requires comparing the saved external head.
    expect(verifyJournal(raw.split("\n")[0] + "\n").head).not.toBe(
      journal.events.at(-1)!.hash,
    );
  });
  it("rejects events without a known loop/stage before writing them", async () => {
    const path = join(await temp(), "events.jsonl"),
      journal = await Journal.create(path);
    await expect(
      journal.append({ ...input, stage: "invented" } as unknown as EventInput),
    ).rejects.toThrow();
    expect(await readFile(path, "utf8")).toBe("");
  });
});

describe("controller write fence", () => {
  async function run(paths = ["test/allowed.mjs"]): Promise<Run> {
    return {
      id: "guard-test",
      factoryDigest: await digest(factory),
      revision: "test-revision",
      repository: "lukeed/clsx",
      author: "pilot-controller",
      attempt: 1,
      changedFiles: paths,
      evidence: [],
    };
  }
  it("writes a declared allowed file", async () => {
    const root = await temp();
    await guardedWrite(
      root,
      "test/allowed.mjs",
      "expected",
      factory,
      await run(),
    );
    expect(await readFile(join(root, "test/allowed.mjs"), "utf8")).toBe(
      "expected",
    );
  });
  it.each([
    "package.json",
    "../outside.mjs",
    "src/../../outside.mjs",
    "C:/outside.mjs",
    "src\\outside.mjs",
  ])("rejects forbidden or escaping path %s", async (path) => {
    await expect(
      guardedWrite(await temp(), path, "bad", factory, await run([path])),
    ).rejects.toThrow();
  });
  it("rejects an undeclared write even when the declared set passes", async () => {
    await expect(
      guardedWrite(
        await temp(),
        "src/surprise.js",
        "bad",
        factory,
        await run(),
      ),
    ).rejects.toThrow("Undeclared");
  });
  it("rejects an exhausted retry budget, a foreign policy and a foreign repository", async () => {
    for (const change of [
      { attempt: 3 },
      { repository: "other/repo" },
      { factoryDigest: "0".repeat(64) },
    ]) {
      await expect(
        guardedWrite(await temp(), "test/allowed.mjs", "bad", factory, {
          ...(await run()),
          ...change,
        }),
      ).rejects.toThrow("Fence");
    }
  });
  it("rejects a symlink/junction leading outside the snapshot", async () => {
    const root = await temp(),
      outside = await temp();
    await mkdir(join(root, "test"));
    await symlink(
      outside,
      join(root, "test", "linked"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await expect(
      guardedWrite(
        root,
        "test/linked/out.mjs",
        "bad",
        factory,
        await run(["test/linked/out.mjs"]),
      ),
    ).rejects.toThrow("Symlink");
    await expect(readFile(join(outside, "out.mjs"))).rejects.toThrow();
  });
});

describe("retained public-repository results", () => {
  it("verifies every listed artifact and the saved event-chain head", async () => {
    expect(
      verifyJournal(await readFile(join(folder, "events.jsonl"), "utf8")),
    ).toEqual(report.integrity);
    for (const artifact of report.artifacts) {
      const bytes = await readFile(join(folder, artifact.path));
      expect(sha256(bytes), artifact.path).toBe(artifact.sha256);
      expect(bytes.length, artifact.path).toBe(artifact.bytes);
    }
  });
  it("retains actual failure and recovery, blocks the write and never invents owner approval", () => {
    expect(report.commit).toBe("925494cf31bcd97d3337aacd34e659e80cae7fe2");
    expect(report.runs.map((r) => r.outcome)).toEqual([
      "awaiting-owner",
      "awaiting-owner",
      "fence-blocked",
    ]);
    const repair = report.runs.find((r) => r.id === "repair")!;
    expect(
      repair.checks.filter((c) => c.kind === "behavior").map((c) => c.exitCode),
    ).toEqual([1, 0]);
    expect(repair.evaluations.map((e) => e.nextStage)).toEqual([
      "verify",
      "handoff",
    ]);
    expect(report.runs.find((r) => r.id === "fence")!.checks).toEqual([]);
    expect(report.events.some((e) => e.type === "write.prevented")).toBe(true);
    expect(report.events.some((e) => e.type === "file.unchanged")).toBe(true);
    for (const r of report.runs)
      expect(
        r.evaluations.at(-1)!.stages.find((s) => s.id === "handoff")!.status,
      ).not.toBe("pass");
  });
});
