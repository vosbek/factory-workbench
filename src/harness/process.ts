import { spawn, execFile } from "node:child_process";

export interface CommandResult {
  executable: string;
  args: string[];
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  termination:
    "exited" | "timeout" | "cancelled" | "output-limit" | "spawn-error";
}
export function command(
  executable: string,
  args: string[],
  options: {
    cwd: string;
    timeoutMs?: number;
    maxBytes?: number;
    input?: string;
    signal?: AbortSignal;
    env?: NodeJS.ProcessEnv;
  },
): Promise<CommandResult> {
  if (options.signal?.aborted)
    return Promise.resolve({
      executable,
      args,
      exitCode: null,
      stdout: "",
      stderr: "",
      durationMs: 0,
      termination: "cancelled",
    });
  return new Promise((resolve) => {
    const started = performance.now();
    let stdout = "",
      stderr = "",
      bytes = 0,
      settled = false;
    let termination: CommandResult["termination"] = "exited";
    const child = spawn(executable, args, {
      cwd: options.cwd,
      shell: false,
      windowsHide: true,
      detached: process.platform !== "win32",
      env: options.env ?? process.env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    function stop(reason: CommandResult["termination"]) {
      if (termination !== "exited") return;
      termination = reason;
      if (child.pid) {
        if (process.platform === "win32")
          execFile(
            "taskkill.exe",
            ["/PID", String(child.pid), "/T", "/F"],
            { windowsHide: true },
            (error) => {
              if (error) child.kill();
            },
          );
        else {
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            child.kill("SIGKILL");
          }
        }
      }
    }
    const timer = setTimeout(() => stop("timeout"), options.timeoutMs ?? 30000);
    const abort = () => stop("cancelled");
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) abort();
    function capture(chunk: Buffer, channel: "stdout" | "stderr") {
      const limit = options.maxBytes ?? 2_000_000;
      const text = chunk
        .subarray(0, Math.max(0, limit - bytes))
        .toString("utf8");
      bytes += chunk.length;
      if (channel === "stdout") stdout += text;
      else stderr += text;
      if (bytes > limit) stop("output-limit");
    }
    child.stdout.on("data", (chunk: Buffer) => capture(chunk, "stdout"));
    child.stderr.on("data", (chunk: Buffer) => capture(chunk, "stderr"));
    child.stdin.on("error", () => {});
    child.stdin.end(options.input ?? "");
    function done(exitCode: number | null) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", abort);
      resolve({
        executable,
        args,
        stdout,
        stderr,
        exitCode,
        termination,
        durationMs: Math.round(performance.now() - started),
      });
    }
    child.on("error", (e) => {
      termination = "spawn-error";
      stderr += e.message;
      done(null);
    });
    child.on("close", done);
  });
}
export function requireSuccess(result: CommandResult) {
  if (result.termination !== "exited" || result.exitCode !== 0)
    throw new Error(
      `Command ${result.termination}, exit ${result.exitCode}: ${result.stderr.slice(-1500)}`,
    );
  return result.stdout;
}
// Keep CLI login locations and executable lookup; do not pass service tokens to children.
export function minimalEnvironment(): NodeJS.ProcessEnv {
  const allowed = new Set([
    "path",
    "systemroot",
    "windir",
    "comspec",
    "temp",
    "tmp",
    "home",
    "userprofile",
    "appdata",
    "localappdata",
    "homedrive",
    "homepath",
    "pathext",
  ]);
  return Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      allowed.has(key.toLowerCase()),
    ),
  );
}
