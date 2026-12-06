import { describe, expect, it } from "vitest";
import { demoCorpus, demoRun, demoTime } from "../src/core/demo";
import { discover } from "../src/core/discovery";
import { canonical, digest, draftFactory, evaluate } from "../src/core/factory";
import { CheckKindSchema } from "../src/core/schema";
import {
  explainGuardrails,
  GuardrailReviewSchema,
  readGuardrailReview,
  reviewMarkdown,
  reviewStorageKey,
  templateSelection,
} from "../src/core/guardrails";

const candidate = discover(demoCorpus)[0];
const draft = () => draftFactory(candidate);
const review = () => ({
  version: 1 as const,
  factoryDigest: "a".repeat(64),
  ruleId: "attempt-limit",
  disposition: "change" as const,
  reviewer: "Application owner",
  rationale:
    "Two attempts cover one implementation and one evidence-driven correction.",
  basis: "Need retry outcomes before qualification.",
  tradeoff: "Some recoverable failures will need human help.",
  proposal:
    "Change maxAttempts to 2 and check behavior at attempts 1, 2, and 3.",
  recordedAt: "2026-12-06T12:00:00.000Z",
});

describe("human guardrail explanations", () => {
  it("uses actual policy settings without asserting calibrated selection reasons", () => {
    const f = draft();
    f.fence.maxAttempts = 2;
    f.fence.maxFiles = 1;
    f.fence.maxEvidenceAgeHours = 6;
    const rules = explainGuardrails(f);
    expect(rules.find((r) => r.id === "attempt-limit")?.setting).toBe(
      "At most 2 attempts",
    );
    expect(rules.find((r) => r.id === "attempt-limit")?.reconsider).toContain(
      "Why allow 2 attempts?",
    );
    expect(rules.find((r) => r.id === "file-limit")?.setting).toContain(
      "1 changed files",
    );
    expect(rules.find((r) => r.id === "freshness")?.setting).toContain(
      "6 hours",
    );
    expect(rules.find((r) => r.id === "paths")?.mechanism).toContain(
      "actual writes",
    );
    expect(rules.find((r) => r.id === "producers")?.mechanism).toContain(
      "not authenticated",
    );
  });
  it("explains every supported check and all scope decisions without duplicate entries", () => {
    const f = draft();
    f.stages[3].checks = [...CheckKindSchema.options];
    const rules = explainGuardrails(f);
    expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length);
    for (const kind of CheckKindSchema.options) {
      const r = rules.find((r) => r.id === `check:${kind}`)!;
      expect(r.risk.length).toBeGreaterThan(30);
      expect(r.mechanism).toContain("does not run or inspect the test");
      expect(r.reconsider).toContain("?");
    }
  });
  it("traces matching template defaults and work-type choices, never attributing a modified policy", () => {
    const f = draft();
    expect(templateSelection(f, candidate, "repository")).toContain(
      `${candidate.occurrences} distinct work items`,
    );
    expect(templateSelection(f, candidate, "attempt-limit")).toContain(
      "not calibrated",
    );
    const ui = discover(demoCorpus).find((c) => c.intent === "ui-change")!;
    expect(templateSelection(draftFactory(ui), ui, "check:journey")).toContain(
      "UI work selects",
    );
    f.fence.maxAttempts++;
    expect(templateSelection(f, candidate, "attempt-limit")).toBeUndefined();
    expect(templateSelection(draft(), undefined, "paths")).toBeUndefined();
  });
  it("requires a reason, evidence, cost, identity, and a concrete change proposal", () => {
    expect(GuardrailReviewSchema.safeParse(review()).success).toBe(true);
    for (const key of [
      "rationale",
      "basis",
      "tradeoff",
      "reviewer",
      "proposal",
    ])
      expect(
        GuardrailReviewSchema.safeParse({ ...review(), [key]: " " }).success,
      ).toBe(false);
    expect(
      GuardrailReviewSchema.safeParse({
        ...review(),
        disposition: "investigate",
        proposal: "",
      }).success,
    ).toBe(true);
    expect(
      GuardrailReviewSchema.safeParse({ ...review(), approved: true }).success,
    ).toBe(false);
  });
  it("rejects corrupt, oversized, wrong-policy, and wrong-rule stored drafts", () => {
    const r = review();
    const raw = JSON.stringify(r);
    expect(readGuardrailReview(raw, r.factoryDigest, r.ruleId)).toEqual(r);
    expect(() => readGuardrailReview(raw, "b".repeat(64), r.ruleId)).toThrow(
      "different policy",
    );
    expect(() => readGuardrailReview(raw, r.factoryDigest, "paths")).toThrow(
      "different policy",
    );
    expect(() => readGuardrailReview("{", r.factoryDigest, r.ruleId)).toThrow();
    expect(() =>
      readGuardrailReview("x".repeat(50001), r.factoryDigest, r.ruleId),
    ).toThrow("size limit");
    expect(reviewStorageKey(r.factoryDigest, r.ruleId)).not.toBe(
      reviewStorageKey("b".repeat(64), r.ruleId),
    );
  });
  it("exports a readable, explicitly unapproved record and escapes active Markdown/HTML", () => {
    const r = {
      ...review(),
      rationale:
        '<img src=x onerror="alert(1)"> [execute](javascript:alert(1))',
    };
    const rule = explainGuardrails(draft()).find((x) => x.id === r.ruleId)!;
    const md = reviewMarkdown(r, rule);
    expect(md).toContain("Not an approval or a policy change");
    expect(md).toContain("## Supporting evidence");
    expect(md).toContain("&lt;img");
    expect(md).not.toContain("<img");
    expect(md).not.toContain("[execute](javascript:");
  });
  it("curation and explanations never alter the policy, its fingerprint, or gate outcomes", async () => {
    const f = draft();
    const before = canonical(f);
    const fingerprint = await digest(f);
    const run = await demoRun(f, "passing");
    const outcome = await evaluate(f, run, demoTime);
    const rule = explainGuardrails(f).find((r) => r.id === "attempt-limit")!;
    const r = readGuardrailReview(
      JSON.stringify({ ...review(), factoryDigest: fingerprint }),
      fingerprint,
      rule.id,
    );
    reviewMarkdown(r, rule);
    expect(canonical(f)).toBe(before);
    expect(await digest(f)).toBe(fingerprint);
    expect(await evaluate(f, run, demoTime)).toEqual(outcome);
    expect(outcome.fence.find((d) => d.id === "qualification")?.status).toBe(
      "blocked",
    );
  });
});
