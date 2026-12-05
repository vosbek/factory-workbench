import { parseDocument, stringify } from "yaml";
import {
  FactorySchema,
  RunSchema,
  safePath,
  type Factory,
  type Run,
  type CheckKind,
} from "./schema";
import type { Candidate } from "./discovery";

export function parseFactory(yaml: string): Factory {
  if (yaml.length > 250000) throw new Error("Factory YAML exceeds 250 KB");
  const doc = parseDocument(yaml, { uniqueKeys: true });
  if (doc.errors.length)
    throw new Error(doc.errors.map((e) => e.message).join("\n"));
  return FactorySchema.parse(doc.toJS({ maxAliasCount: 20 }));
}
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map(
        (k) =>
          `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`,
      )
      .join(",")}}`;
  return JSON.stringify(value);
}
export async function digest(value: unknown): Promise<string> {
  const hash = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonical(value)),
  );
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export function draftFactory(candidate: Candidate): Factory {
  const verification: CheckKind[] =
    candidate.intent === "ui-change"
      ? ["static", "unit", "journey", "accessibility"]
      : candidate.intent === "dependency-update"
        ? ["static", "unit", "security", "integration"]
        : ["static", "unit", "contract", "integration", "property"];
  return FactorySchema.parse({
    version: 1,
    id: candidate.id,
    name: candidate.name,
    purpose: `A reviewable paved path for ${candidate.name.toLowerCase()}.`,
    owner: candidate.teams[0] ?? "Unassigned",
    status: "draft",
    evidenceRefs: candidate.evidenceRefs,
    fence: {
      repositories: candidate.repositories,
      allowedPathPrefixes: ["src/", "tests/"],
      deniedPathPrefixes: [".github/", "infra/", ".env"],
      maxFiles: 20,
      maxAttempts: 3,
      maxEvidenceAgeHours: 24,
      producers: ["ci"],
      reviewers: ["team-owner"],
    },
    stages: [
      {
        id: "intent",
        name: "Capture intent",
        component: "capture-intent",
        owner: "Product owner",
        instruction:
          "Record acceptance criteria, exclusions, and a reproducible outcome.",
        checks: ["intent"],
      },
      {
        id: "impact",
        name: "Map the impact",
        component: "analyze-impact",
        owner: "Application team",
        instruction:
          "Trace affected repositories and contracts; identify missing ownership.",
        checks: ["architecture"],
      },
      {
        id: "implement",
        name: "Implement in bounds",
        component: "implement",
        owner: "Engineering harness",
        instruction:
          "Use the approved pattern within the fence; supply static analysis evidence.",
        checks: ["static"],
      },
      {
        id: "verify",
        name: "Verify the behavior",
        component: "verify",
        owner: "Independent verifier",
        instruction:
          "Exercise acceptance criteria and negative cases at this exact revision.",
        checks: verification,
      },
      {
        id: "handoff",
        name: "Owner handoff",
        component: "human-review",
        owner: "Team owner",
        instruction:
          "Inspect the diff and evidence; record a decision for this revision and policy.",
        checks: ["human"],
      },
    ],
  });
}
export function factoryYaml(factory: Factory): string {
  return stringify(FactorySchema.parse(factory));
}
const matchesPrefix = (file: string, prefix: string) =>
  prefix.endsWith("/")
    ? file.startsWith(prefix)
    : file === prefix || file.startsWith(`${prefix}/`);
export interface Decision {
  id: string;
  status: "pass" | "blocked";
  reason: string;
  evidenceIds: string[];
}
export interface Evaluation {
  status: "blocked" | "ready-for-handoff";
  factoryDigest: string;
  runId: string;
  evaluatedAt: string;
  fence: Decision[];
  stages: {
    id: string;
    name: string;
    status: "pass" | "blocked" | "waiting";
    checks: Decision[];
  }[];
  nextStage: string | null;
  limitations: string[];
}
export async function evaluate(
  factoryInput: Factory,
  runInput: Run,
  now: string,
): Promise<Evaluation> {
  const factory = FactorySchema.parse(factoryInput),
    run = RunSchema.parse(runInput);
  const time = Date.parse(now);
  if (!Number.isFinite(time))
    throw new Error("Evaluation time must be a valid timestamp");
  const fingerprint = await digest(factory);
  const decision = (
    id: string,
    ok: boolean,
    reason: string,
    evidenceIds: string[] = [],
  ): Decision => ({ id, status: ok ? "pass" : "blocked", reason, evidenceIds });
  const invalidPaths = run.changedFiles.filter(
    (p) =>
      !safePath(p) ||
      p.endsWith("/") ||
      !factory.fence.allowedPathPrefixes.some((x) => matchesPrefix(p, x)) ||
      factory.fence.deniedPathPrefixes.some((x) =>
        matchesPrefix(p.toLowerCase(), x.toLowerCase()),
      ),
  );
  const fence = [
    decision(
      "qualification",
      factory.status === "qualified",
      factory.status === "qualified"
        ? "Factory is marked qualified; authority must be checked by the host."
        : "Draft factory: qualification is required before use.",
    ),
    decision(
      "policy-binding",
      run.factoryDigest === fingerprint,
      "Evidence and run must refer to the current factory digest.",
    ),
    decision(
      "repository",
      factory.fence.repositories.includes(run.repository),
      `Repository scope: ${run.repository}`,
    ),
    decision(
      "paths",
      !invalidPaths.length,
      invalidPaths.length
        ? `Outside the fence: ${invalidPaths.join(", ")}`
        : "All declared paths are inside the allowed boundary.",
    ),
    decision(
      "file-limit",
      run.changedFiles.length <= factory.fence.maxFiles,
      `${run.changedFiles.length} changed files; limit ${factory.fence.maxFiles}.`,
    ),
    decision(
      "attempt-limit",
      run.attempt <= factory.fence.maxAttempts,
      `Attempt ${run.attempt}; limit ${factory.fence.maxAttempts}.`,
    ),
  ];
  let blocked = fence.some((x) => x.status === "blocked");
  const stages = factory.stages.map((stage) => {
    const checks = stage.checks.map((kind) => {
      const relevant = run.evidence.filter(
        (e) => e.stage === stage.id && e.kind === kind,
      );
      if (!relevant.length)
        return decision(
          kind,
          false,
          `Missing ${kind} evidence for ${stage.name}.`,
        );
      const invalid = relevant.filter(
        (e) =>
          e.revision !== run.revision ||
          e.factoryDigest !== fingerprint ||
          !(
            kind === "human" ? factory.fence.reviewers : factory.fence.producers
          ).includes(e.producer) ||
          ((kind === "human" || stage.component === "verify") &&
            e.producer === run.author) ||
          Date.parse(e.recordedAt) > time ||
          time - Date.parse(e.recordedAt) >
            factory.fence.maxEvidenceAgeHours * 3600000,
      );
      if (invalid.length)
        return decision(
          kind,
          false,
          "Evidence is stale, from the future, for another revision/policy, or from an ineligible producer. Replace it with a fresh verified evidence set.",
          invalid.map((e) => e.id),
        );
      const failed = relevant.filter((e) => e.result !== "pass");
      return decision(
        kind,
        !failed.length,
        failed.length
          ? "A failed or unexecuted result blocks this check."
          : "Passing reported result, bound to the revision and factory.",
        relevant.map((e) => e.id),
      );
    });
    const status = blocked
      ? "waiting"
      : checks.every((c) => c.status === "pass")
        ? "pass"
        : "blocked";
    if (status === "blocked") blocked = true;
    return {
      id: stage.id,
      name: stage.name,
      status: status as "pass" | "blocked" | "waiting",
      checks,
    };
  });
  return {
    status: blocked ? "blocked" : "ready-for-handoff",
    factoryDigest: fingerprint,
    runId: run.id,
    evaluatedAt: now,
    fence,
    stages,
    nextStage: stages.find((s) => s.status !== "pass")?.id ?? null,
    limitations: [
      "Reported evidence is not authenticated or fetched by this evaluator.",
      "The host must attest producers, verify artifact hashes, and enforce permissions and branch protection.",
      "A passing evaluation does not merge, deploy, or prove business correctness.",
    ],
  };
}
