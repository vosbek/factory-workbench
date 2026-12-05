import { readdir, lstat, readFile, writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { sha256 } from "../pilot/journal";
import { ProposalSchema, TaskSchema, type Task } from "./contracts";

export type Inventory = Record<string, { sha256: string; bytes: number }>;
export async function inventory(root: string): Promise<Inventory> {
  const result: Inventory = {};
  let total = 0;
  async function walk(relative: string) {
    for (const entry of await readdir(join(root, relative), {
      withFileTypes: true,
    })) {
      if (!relative && entry.name === ".git") continue;
      const path = relative ? `${relative}/${entry.name}` : entry.name;
      const stat = await lstat(join(root, path));
      if (stat.isSymbolicLink()) throw new Error(`Symlink rejected: ${path}`);
      if (stat.isDirectory()) await walk(path);
      else if (stat.isFile()) {
        if (
          stat.size > 2_000_000 ||
          (total += stat.size) > 30_000_000 ||
          Object.keys(result).length >= 5000
        )
          throw new Error("Snapshot exceeds inventory limits");
        const bytes = await readFile(join(root, path));
        result[path] = { sha256: sha256(bytes), bytes: bytes.length };
      } else throw new Error(`Special file rejected: ${path}`);
    }
  }
  await walk("");
  return Object.fromEntries(
    Object.entries(result).sort(([a], [b]) => a.localeCompare(b)),
  );
}
export function changedPaths(before: Inventory, after: Inventory): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((p) => before[p]?.sha256 !== after[p]?.sha256)
    .sort();
}
export async function applyProposal(root: string, task: Task, raw: unknown) {
  TaskSchema.parse(task);
  const proposal = ProposalSchema.parse(raw),
    before = await inventory(root),
    seen = new Set<string>();
  for (const file of proposal.files) {
    const key = file.path.toLowerCase();
    if (seen.has(key) || !task.allowedFiles.includes(file.path))
      throw new Error(`Fence rejected proposed path: ${file.path}`);
    seen.add(key);
    if (!before[file.path] || before[file.path].sha256 !== file.baseSha256)
      throw new Error(`Stale or missing base file: ${file.path}`);
    if (sha256(file.content) === file.baseSha256)
      throw new Error(`No change proposed: ${file.path}`);
  }
  // Validate the entire proposal before the first write. No deletions, shell patches or new paths in v1.
  for (const file of proposal.files) {
    await mkdir(dirname(join(root, file.path)), { recursive: true });
    await writeFile(join(root, file.path), file.content);
  }
  const after = await inventory(root),
    changed = changedPaths(before, after);
  if (changed.some((p) => !task.allowedFiles.includes(p)))
    throw new Error("Unexpected write outside proposal");
  return { proposal, changed, before, after };
}
