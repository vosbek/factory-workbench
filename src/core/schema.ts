import { z } from "zod";

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,159}$/);
const text = z.string().trim().min(1).max(10000);
const timestamp = z.string().datetime({ offset: true });
const unique = (xs: string[]) => new Set(xs).size === xs.length;
export const SourceSchema = z.enum([
  "github",
  "jira",
  "figma",
  "glean",
  "repository",
  "manual",
]);
export const RecordSchema = z
  .object({
    id,
    source: SourceSchema,
    locator: text,
    title: text,
    excerpt: text,
    observedAt: timestamp,
    revision: text,
    repository: text,
    team: text,
    workItem: text,
    intent: z.enum([
      "api-change",
      "business-rule",
      "ui-change",
      "dependency-update",
      "incident",
      "unknown",
    ]),
    activity: z.enum([
      "intake",
      "design",
      "implement",
      "review",
      "verify",
      "release",
      "correction",
      "inventory",
    ]),
    authority: z.enum(["observed", "inferred", "approved"]),
    tags: z.array(text).max(50),
    contradicts: z.array(id).max(50),
  })
  .strict();
export const CorpusSchema = z
  .object({
    version: z.literal(1),
    name: text,
    mode: z.enum(["demo", "imported"]),
    expectedRepositories: z.number().int().positive().max(10000),
    records: z.array(RecordSchema).max(50000),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (!unique(c.records.map((r) => r.id)))
      ctx.addIssue({ code: "custom", message: "Record IDs must be unique" });
    const ids = new Set(c.records.map((r) => r.id));
    for (const r of c.records)
      for (const ref of r.contradicts) {
        if (!ids.has(ref) || ref === r.id)
          ctx.addIssue({
            code: "custom",
            message: `Invalid contradiction reference: ${ref}`,
          });
      }
  });
export const CheckKindSchema = z.enum([
  "intent",
  "architecture",
  "static",
  "unit",
  "property",
  "contract",
  "integration",
  "journey",
  "accessibility",
  "security",
  "mutation",
  "formal",
  "human",
]);
export const FactorySchema = z
  .object({
    version: z.literal(1),
    id,
    name: text,
    purpose: text,
    owner: text,
    status: z.enum(["draft", "qualified"]),
    evidenceRefs: z.array(id),
    fence: z
      .object({
        repositories: z.array(text).min(1),
        allowedPathPrefixes: z.array(text).min(1),
        deniedPathPrefixes: z.array(text),
        maxFiles: z.number().int().positive().max(10000),
        maxAttempts: z.number().int().positive().max(100),
        maxEvidenceAgeHours: z.number().positive().max(8760),
        producers: z.array(text).min(1),
        reviewers: z.array(text).min(1),
      })
      .strict(),
    stages: z
      .array(
        z
          .object({
            id,
            name: text,
            component: z.enum([
              "capture-intent",
              "analyze-impact",
              "implement",
              "verify",
              "human-review",
            ]),
            owner: text,
            instruction: text,
            checks: z.array(CheckKindSchema).min(1),
          })
          .strict(),
      )
      .min(1)
      .max(30),
  })
  .strict()
  .superRefine((f, ctx) => {
    if (!unique(f.stages.map((s) => s.id)))
      ctx.addIssue({ code: "custom", message: "Stage IDs must be unique" });
    for (const s of f.stages)
      if (!unique(s.checks))
        ctx.addIssue({
          code: "custom",
          message: `Duplicate checks in ${s.id}`,
        });
    if (!f.stages.some((s) => s.checks.includes("human")))
      ctx.addIssue({
        code: "custom",
        message: "A human qualification/handoff gate is required in v1",
      });
    for (const prefix of [
      ...f.fence.allowedPathPrefixes,
      ...f.fence.deniedPathPrefixes,
    ]) {
      if (!safePath(prefix))
        ctx.addIssue({
          code: "custom",
          message: `Unsafe path prefix: ${prefix}`,
        });
    }
  });
export function safePath(path: string): boolean {
  return (
    path.length > 0 &&
    !path.startsWith("/") &&
    !path.includes("\\") &&
    !/[:\x00-\x1f]/.test(path) &&
    path
      .split("/")
      .every(
        (part, i, parts) =>
          part !== ".." &&
          part !== "." &&
          (part !== "" || i === parts.length - 1),
      )
  );
}
export const RunSchema = z
  .object({
    id,
    factoryDigest: z.string().regex(/^[a-f0-9]{64}$/),
    revision: text,
    repository: text,
    author: text,
    attempt: z.number().int().positive(),
    changedFiles: z
      .array(text)
      .max(10000)
      .refine(unique, "Changed paths must be unique"),
    evidence: z
      .array(
        z
          .object({
            id,
            stage: id,
            kind: CheckKindSchema,
            result: z.enum(["pass", "fail", "not-run"]),
            revision: text,
            factoryDigest: z.string().regex(/^[a-f0-9]{64}$/),
            producer: text,
            recordedAt: timestamp,
            artifact: text,
            artifactDigest: z.string().regex(/^[a-f0-9]{64}$/),
            summary: text,
          })
          .strict(),
      )
      .max(10000),
  })
  .strict()
  .refine(
    (r) => unique(r.evidence.map((e) => e.id)),
    "Evidence IDs must be unique",
  );

export type Corpus = z.infer<typeof CorpusSchema>;
export type Observation = z.infer<typeof RecordSchema>;
export type Factory = z.infer<typeof FactorySchema>;
export type Run = z.infer<typeof RunSchema>;
export type CheckKind = z.infer<typeof CheckKindSchema>;
