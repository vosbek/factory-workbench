import { afterEach, describe, expect, it } from "vitest";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import {
  command,
  requireSuccess,
  type CommandResult,
} from "../src/harness/process";
import {
  TaskSchema,
  type HarnessAdapter,
  type AgentRequest,
} from "../src/harness/contracts";
import {
  applyProposal,
  inventory,
  changedPaths,
} from "../src/harness/snapshot";
import { parseVerification, type Verifier } from "../src/harness/verification";
import { runFactoryTask } from "../src/harness/runner";
import { sha256, verifyJournal } from "../src/pilot/journal";
import { ContainerVerifier } from "../src/harness/container";

const roots: string[] = [];
async function temp() {
  const path = await mkdtemp(join(tmpdir(), "factory-harness-"));
  roots.push(path);
  return path;
}
afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (!resolve(root).startsWith(resolve(tmpdir()) + sep + "factory-harness-"))
      throw new Error("Unsafe test cleanup path");
    await rm(root, { recursive: true, force: true });
  }
});
const seed = JSON.parse(
  await readFile(resolve("examples/clsx-own-keys.task.json"), "utf8"),
);
const source = await readFile(
  resolve("public/pilots/2026-12-05T00-36-11-855Z-a34b3e12/source/index.js"),
  "utf8",
);
const success: CommandResult = {
  executable: "test-fixture",
  args: [],
  exitCode: 0,
  termination: "exited",
  durationMs: 0,
  stdout: "",
  stderr: "",
};
const verifierScript = resolve("scripts/harness-verifier.mjs");
// This verifier executes only the controlled test fixture; production uses ContainerVerifier.
const verifier: Verifier = {
  async verify(cwd, signal) {
    const syntax = await command(
      process.execPath,
      ["--check", join(cwd, "src/index.js")],
      { cwd, signal },
    );
    const behavior = await command(
      process.execPath,
      ["--experimental-vm-modules", verifierScript, join(cwd, "src/index.js")],
      { cwd, signal },
    );
    return { syntax, behavior, suite: parseVerification(behavior) };
  },
};
async function fixture() {
  const root = await temp(),
    repo = join(root, "source");
  await mkdir(join(repo, "src"), { recursive: true });
  await writeFile(join(repo, "src/index.js"), source);
  await writeFile(join(repo, "license"), "Test fixture");
  await writeFile(join(repo, "package.json"), "{}");
  for (const args of [
    ["init", "-b", "main"],
    ["config", "user.name", "Factory test"],
    ["config", "user.email", "factory-test@example.invalid"],
    ["config", "core.autocrlf", "false"],
    ["add", "."],
    ["commit", "-m", "fixture"],
  ])
    requireSuccess(await command("git", args, { cwd: repo }));
  const revision = requireSuccess(
    await command("git", ["rev-parse", "HEAD"], { cwd: repo }),
  ).trim();
  return {
    root,
    repo,
    task: TaskSchema.parse({ ...seed, source: repo, revision }),
  };
}
const fixed = (s: string) =>
  s.replace(
    "if (mix[y]) {",
    "if (Object.prototype.hasOwnProperty.call(mix, y) && mix[y]) {",
  );
const propose = (request: AgentRequest, content: string) => ({
  command: success,
  proposal: {
    summary: "Fixture implementation",
    files: [
      { path: "src/index.js", baseSha256: request.files[0].sha256, content },
    ],
  },
});

describe("proposal fence", () => {
  it("validates every path and base before writing any bytes", async () => {
    const { repo, task } = await fixture();
    const good = {
      path: "src/index.js",
      baseSha256: sha256(source),
      content: fixed(source),
    };
    for (const files of [
      [good, { ...good, path: "package.json" }],
      [{ ...good, baseSha256: "0".repeat(64) }],
      [good, good],
      [{ ...good, path: "../outside.js" }],
      [{ ...good, content: source }],
    ]) {
      await expect(
        applyProposal(repo, task, { summary: "Test", files }),
      ).rejects.toThrow();
      expect(await readFile(join(repo, "src/index.js"), "utf8")).toBe(source);
    }
    expect(
      (await applyProposal(repo, task, { summary: "Test", files: [good] }))
        .changed,
    ).toEqual(["src/index.js"]);
  });
  it("detects ignored files and rejects filesystem links", async () => {
    const root = await temp();
    await writeFile(join(root, ".gitignore"), "ignored.txt");
    const before = await inventory(root);
    await writeFile(join(root, "ignored.txt"), "hidden change");
    expect(changedPaths(before, await inventory(root))).toEqual([
      "ignored.txt",
    ]);
    const external = await temp();
    await symlink(
      external,
      join(root, "escape"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await expect(inventory(root)).rejects.toThrow("Symlink rejected");
  });
  it("does not accept a broadened path policy for the registered recipe", () => {
    expect(() =>
      TaskSchema.parse({ ...seed, allowedFiles: ["package.json"] }),
    ).toThrow();
    expect(() => TaskSchema.parse({ ...seed, maxAttempts: 0 })).toThrow();
    expect(
      () => new ContainerVerifier(verifierScript, "node:latest", ""),
    ).toThrow("immutable image ID");
  });
});

describe("bounded process transport", () => {
  it("preserves literal arguments without shell interpolation", async () => {
    const result = await command(
      process.execPath,
      [
        "-e",
        "process.stdout.write(process.argv[1])",
        "literal $(command); & value",
      ],
      { cwd: process.cwd() },
    );
    expect(requireSuccess(result)).toBe("literal $(command); & value");
  });
  it("terminates timeouts, cancellation and excessive output", async () => {
    const timeout = await command(
      process.execPath,
      ["-e", "setInterval(()=>{},1000)"],
      { cwd: process.cwd(), timeoutMs: 100 },
    );
    expect(timeout.termination).toBe("timeout");
    const abort = new AbortController();
    abort.abort();
    expect(
      (
        await command("not-a-real-program", [], {
          cwd: process.cwd(),
          signal: abort.signal,
        })
      ).termination,
    ).toBe("cancelled");
    const output = await command(
      process.execPath,
      ["-e", "process.stdout.write('x'.repeat(10000))"],
      { cwd: process.cwd(), maxBytes: 100 },
    );
    expect(output.termination).toBe("output-limit");
    expect(output.stdout.length).toBeLessThanOrEqual(100);
    expect(() => requireSuccess(output)).toThrow();
  });
  it("distinguishes launch failure from command success", async () => {
    expect(
      (await command("factory-no-such-executable", [], { cwd: process.cwd() }))
        .termination,
    ).toBe("spawn-error");
  });
});

describe("independent verification", () => {
  it("detects the baseline defect and rejects incomplete or inconsistent evidence", async () => {
    const { repo } = await fixture();
    const result = await verifier.verify(repo);
    expect(result.suite.failed).toBe(2);
    expect(() =>
      parseVerification({ ...result.behavior, exitCode: 0 }),
    ).toThrow("disagree");
    const missing = structuredClone(result.suite);
    missing.cases.pop();
    expect(() =>
      parseVerification({
        ...result.behavior,
        stdout: JSON.stringify(missing),
      }),
    ).toThrow("omitted");
    const wrong = structuredClone(result.suite);
    wrong.cases.forEach((c) => (c.kind = "unit"));
    expect(() =>
      parseVerification({ ...result.behavior, stdout: JSON.stringify(wrong) }),
    ).toThrow("check kinds");
  });
});

describe("factory delivery and repair loop", () => {
  it("feeds real failed checks into a fresh bounded retry and stops for owner review", async () => {
    const { root, repo, task } = await fixture();
    const requests: AgentRequest[] = [];
    const adapter: HarnessAdapter = {
      name: "fixture",
      async propose(r) {
        requests.push(r);
        return propose(
          r,
          r.attempt === 1
            ? r.files[0].content + "\n// incomplete fixture attempt\n"
            : fixed(r.files[0].content),
        );
      },
    };
    const result = await runFactoryTask(task, {
      root,
      adapter,
      verifier,
      isolation: { mode: "test-fixture" },
    });
    expect(result.status).toBe("awaiting-owner");
    expect(result.attempts).toBe(2);
    expect(requests).toHaveLength(2);
    expect(requests[0].cwd).not.toBe(requests[1].cwd);
    expect((requests[1].feedback as { failed: number }).failed).toBe(2);
    expect(result.report.runs[0].evaluations[0].nextStage).toBe("verify");
    expect(result.report.runs[0].evaluations[1].nextStage).toBe("handoff");
    expect(result.report.events.some((e) => e.type === "retry.scheduled")).toBe(
      true,
    );
    expect(await readFile(join(repo, "src/index.js"), "utf8")).toBe(source);
    expect(
      verifyJournal(await readFile(join(result.output, "events.jsonl"), "utf8"))
        .head,
    ).toBe(result.report.integrity.head);
    for (const a of result.report.artifacts)
      expect(sha256(await readFile(join(result.output, a.path)))).toBe(
        a.sha256,
      );
  }, 20000);
  it("exhausts the retry budget without inventing approval", async () => {
    const { root, task } = await fixture();
    let calls = 0;
    const adapter: HarnessAdapter = {
      name: "fixture",
      async propose(r) {
        calls++;
        return propose(
          r,
          r.files[0].content + `\n// still wrong ${r.attempt}\n`,
        );
      },
    };
    const result = await runFactoryTask(task, {
      root,
      adapter,
      verifier,
      isolation: { mode: "test-fixture" },
    });
    expect(calls).toBe(2);
    expect(result.status).toBe("exhausted");
    expect(result.report.events.at(-1)?.attempt).toBe(2);
    expect(result.report.events.at(-1)?.stage).toBe("verify");
    expect(result.report.events.some((e) => e.type === "owner.pending")).toBe(
      false,
    );
  }, 20000);
  it("records cancellation and never dispatches a retry", async () => {
    const { root, task } = await fixture();
    const abort = new AbortController();
    let calls = 0;
    const adapter: HarnessAdapter = {
      name: "fixture",
      async propose() {
        calls++;
        abort.abort();
        return {
          command: { ...success, termination: "cancelled", exitCode: null },
          error: "Cancelled",
        };
      },
    };
    const result = await runFactoryTask(task, {
      root,
      adapter,
      verifier,
      isolation: { mode: "test-fixture" },
      signal: abort.signal,
    });
    expect(result.status).toBe("cancelled");
    expect(calls).toBe(1);
    expect(result.report.events.some((e) => e.type === "retry.scheduled")).toBe(
      false,
    );
  }, 20000);
  it.each(["path", "direct-write", "metadata", "timeout"])(
    "stops on %s violations without further invocations",
    async (kind) => {
      const { root, task } = await fixture();
      let calls = 0;
      const adapter: HarnessAdapter = {
        name: "fixture",
        async propose(r) {
          calls++;
          if (kind === "timeout")
            return {
              command: {
                ...success,
                termination: "timeout" as const,
                exitCode: null,
              },
              error: "Timeout",
            };
          if (kind === "direct-write")
            await writeFile(join(r.cwd, "package.json"), "tampered");
          if (kind === "metadata")
            await writeFile(join(r.cwd, ".git/config"), "tampered");
          const p = propose(r, fixed(r.files[0].content));
          if (kind === "path") p.proposal.files[0].path = "package.json";
          return p;
        },
      };
      const result = await runFactoryTask(task, {
        root,
        adapter,
        verifier,
        isolation: { mode: "test-fixture" },
      });
      expect(result.status).toBe("blocked");
      expect(calls).toBe(1);
      expect(result.attempts).toBe(0);
      expect(result.report.events.at(-1)?.details.status).toBe("blocked");
    },
    20000,
  );
});
