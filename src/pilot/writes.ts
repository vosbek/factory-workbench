import { lstat, mkdir, realpath, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { evaluate } from "../core/factory";
import { safePath, type Factory, type Run } from "../core/schema";

// This guards this controller's writes. It is not an OS sandbox for other processes.
export async function guardedWrite(
  root: string,
  path: string,
  bytes: string,
  factory: Factory,
  run: Run,
) {
  const evaluation = await evaluate(factory, run, new Date().toISOString());
  if (evaluation.fence.some((d) => d.status === "blocked"))
    throw new Error("Fence rejected the write");
  if (!run.changedFiles.includes(path) || !safePath(path) || path.endsWith("/"))
    throw new Error("Undeclared or unsafe write");
  const base = await realpath(root),
    destination = resolve(base, path),
    rel = relative(base, destination);
  if (!rel || rel.startsWith(".." + sep) || isAbsolute(rel))
    throw new Error("Write escapes snapshot");
  // Fresh snapshots have no external writers. Reject preexisting symlinks in every component.
  let current = base;
  for (const part of rel.split(sep)) {
    current = resolve(current, part);
    try {
      if ((await lstat(current)).isSymbolicLink())
        throw new Error("Symlink in write path");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, bytes);
}
