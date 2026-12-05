import { z } from "zod";
import { CorpusSchema, type Corpus } from "./schema";

export function importCorpus(raw: string): Corpus {
  if (raw.length > 10_000_000)
    throw new Error(
      "Import exceeds 10 MB; split the export into smaller scoped collections.",
    );
  return CorpusSchema.parse(JSON.parse(raw.replace(/^\uFEFF/, "")));
}
export function mergeCorpora(inputs: Corpus[]): Corpus {
  if (!inputs.length) throw new Error("At least one collection is required");
  const collections = inputs.map((c) => CorpusSchema.parse(c));
  const records = new Map<string, Corpus["records"][number]>();
  for (const corpus of collections)
    for (const record of corpus.records) {
      const previous = records.get(record.id);
      if (previous && JSON.stringify(previous) !== JSON.stringify(record))
        throw new Error(
          `Conflicting observation ID ${record.id}. Reconcile source versions before merging.`,
        );
      records.set(record.id, record);
    }
  return CorpusSchema.parse({
    version: 1,
    name: "Merged ecosystem collection",
    mode: collections.some((c) => c.mode === "demo") ? "demo" : "imported",
    expectedRepositories: Math.max(
      ...collections.map((c) => c.expectedRepositories),
      new Set([...records.values()].map((r) => r.repository)).size,
    ),
    records: [...records.values()].sort((a, b) => a.id.localeCompare(b.id)),
  });
}
const GitHubPulls = z
  .array(
    z.object({
      number: z.number().int().positive(),
      title: z.string().min(1),
      body: z.string().nullable().optional(),
      html_url: z.string().url(),
      updated_at: z.string().datetime(),
      head: z.object({ sha: z.string().min(1) }),
      labels: z.array(z.object({ name: z.string() })).default([]),
    }),
  )
  .max(10000);
export function importGitHubPulls(
  raw: unknown,
  repository: string,
  team: string,
): Corpus {
  const prs = GitHubPulls.parse(raw);
  const valid = [
    "api-change",
    "business-rule",
    "ui-change",
    "dependency-update",
    "incident",
  ] as const;
  return CorpusSchema.parse({
    version: 1,
    name: repository,
    mode: "imported",
    expectedRepositories: 1,
    records: prs.map((pr) => ({
      id: `github-${repository.replace(/[^a-zA-Z0-9._/-]/g, "-")}-${pr.number}`,
      source: "github",
      locator: pr.html_url,
      title: pr.title,
      excerpt: pr.body?.trim().slice(0, 10000) || pr.title,
      observedAt: pr.updated_at,
      revision: pr.head.sha,
      repository,
      team,
      workItem: pr.html_url,
      intent:
        valid.find((i) => pr.labels.some((l) => l.name === `factory:${i}`)) ??
        "unknown",
      activity: "implement",
      authority: "observed",
      tags: pr.labels.map((l) => l.name).slice(0, 50),
      contradicts: [],
    })),
  });
}
