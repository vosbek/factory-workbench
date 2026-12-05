import { readdir, readFile, lstat, realpath } from "node:fs/promises";
import { resolve, relative, sep, basename } from "node:path";
import { createHash } from "node:crypto";
import { CorpusSchema, type Observation } from "./core/schema";

// This inventory records file presence; it never runs repository scripts or claims tests passed.
export async function scanRepository(
  path: string,
  now = new Date().toISOString(),
) {
  const root = await realpath(resolve(path));
  if (!(await lstat(root)).isDirectory())
    throw new Error("Repository path must be a directory");
  const records: Observation[] = [];
  let visited = 0;
  const ignored = new Set([
    ".git",
    "node_modules",
    "dist",
    "build",
    ".venv",
    "vendor",
    "coverage",
    ".factory",
  ]);
  async function walk(folder: string, depth: number) {
    if (depth > 8) return;
    const entries = (await readdir(folder, { withFileTypes: true })).sort(
      (a, b) => a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      if (++visited > 20000)
        throw new Error(
          "Scan exceeded 20,000 entries; narrow the repository scope",
        );
      if (entry.isSymbolicLink()) continue;
      const full = resolve(folder, entry.name),
        rel = relative(root, full).split(sep).join("/");
      if (entry.isDirectory()) {
        if (!ignored.has(entry.name)) await walk(full, depth + 1);
        continue;
      }
      if (
        !entry.isFile() ||
        !(
          /(^|\/)(package.json|pyproject.toml|pom.xml|go.mod|Cargo.toml|README.md|AGENTS.md|CODEOWNERS)$/.test(
            rel,
          ) ||
          /\.github\/workflows\/[^/]+\.ya?ml$/.test(rel) ||
          /(^|\/)adr\/.*\.md$/i.test(rel)
        )
      )
        continue;
      const stat = await lstat(full);
      if (stat.size > 500000) continue;
      const content = await readFile(full, "utf8");
      records.push({
        id: `file-${createHash("sha256")
          .update(`${basename(root)}/${rel}`)
          .digest("hex")
          .slice(0, 16)}`,
        source: "repository",
        locator: `${rel}:1`,
        title: `Inventory: ${rel}`,
        excerpt: `File present (${stat.size} bytes). Presence alone does not establish readiness.`,
        observedAt: now,
        revision: createHash("sha256").update(content).digest("hex"),
        repository: basename(root),
        team: "unknown",
        workItem: `inventory:${basename(root)}/${rel}`,
        intent: "unknown",
        activity: "inventory",
        authority: "observed",
        tags: ["inventory"],
        contradicts: [],
      });
    }
  }
  await walk(root, 0);
  return CorpusSchema.parse({
    version: 1,
    name: `${basename(root)} inventory`,
    mode: "imported",
    expectedRepositories: 1,
    records,
  });
}
