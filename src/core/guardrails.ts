import { z } from "zod";
import type { CheckKind, Factory } from "./schema";
import type { Candidate } from "./discovery";
import { canonical, draftFactory } from "./factory";

/** Explain an exact match to the current generator, not the historical author's intent. */
export function templateSelection(
  factory: Factory,
  candidate: Candidate | undefined,
  ruleId: string,
): string | undefined {
  if (!candidate || canonical(factory) !== canonical(draftFactory(candidate)))
    return undefined;
  const basis = `This policy exactly matches the current draft template for ${candidate.name.toLowerCase()}.`;
  if (ruleId === "repository")
    return `${basis} The generator copies the repositories seen in ${candidate.occurrences} distinct work items in this discovery group. Observed activity is a reason to investigate this scope, not permission to modify those repositories.`;
  if (ruleId.startsWith("check:")) {
    const mapping =
      candidate.intent === "ui-change"
        ? "UI work selects static, unit, journey, and accessibility checks to cover code validity, local behavior, user tasks, and usability barriers."
        : candidate.intent === "dependency-update"
          ? "Dependency work selects static, unit, security, and integration checks to look for compatibility problems, vulnerable dependencies, and broken interactions."
          : "The general template selects static, unit, contract, integration, and property checks to cover local behavior, consumer expectations, component interactions, and edge cases.";
    return `${basis} ${["check:intent", "check:architecture", "check:human"].includes(ruleId) ? "Every draft includes acceptance criteria, impact review, and owner handoff so the work has a defined outcome, assessed scope, and an accountable reviewer." : mapping} This is a work-type heuristic; discovery has not established that these checks are sufficient for this application.`;
  }
  return `${basis} This rule is a starter default shared by generated drafts. Its value was not calibrated from the team's incidents, code, or delivery history. Review the risk and collect application-specific evidence before qualification.`;
}

export type Guardrail = {
  id: string;
  name: string;
  group: "Scope and loops" | "Evidence and authority" | "Required checks";
  setting: string;
  risk: string;
  mechanism: string;
  tradeoff: string;
  reconsider: string;
  source: string;
};

const checks: Record<CheckKind, [string, string, string, string]> = {
  intent: [
    "Acceptance criteria",
    "A technically correct change can solve the wrong problem.",
    "Describe the expected outcome and exclusions before implementation.",
    "Can the owner give a reproducible example of success and of an unacceptable result?",
  ],
  architecture: [
    "Impact review",
    "A local edit can break callers, data flows, or ownership boundaries elsewhere.",
    "Trace the affected interfaces and dependencies against the current revision.",
    "Which callers or repositories are absent from the impact map?",
  ],
  static: [
    "Static checks",
    "Syntax, types, or known code patterns can invalidate a change before it runs.",
    "Run the configured syntax, type, or lint checks; a static label alone does not identify which tools ran.",
    "Which languages and files are covered, and what is only detectable at runtime?",
  ],
  unit: [
    "Unit tests",
    "An edited function may no longer satisfy its local behavior.",
    "Exercise concrete inputs and expected outputs in isolation.",
    "Do assertions express the requested behavior, including negative cases, rather than repeat the implementation?",
  ],
  property: [
    "Property tests",
    "A handful of examples can miss edge cases across a larger input space.",
    "Exercise an invariant across generated inputs; inspect the generator, seed, and example count.",
    "Does the invariant express a real requirement, and can the generator reach the risky cases?",
  ],
  contract: [
    "Contract tests",
    "A producer can pass its own tests while breaking a consumer's assumptions.",
    "Check shared request, response, or API expectations at the boundary.",
    "Which consumer owns the expectation, and does the test include incompatible changes?",
  ],
  integration: [
    "Integration tests",
    "Components that work alone can fail when connected.",
    "Exercise the interaction between components and inspect which dependencies are real or substituted.",
    "Are the relevant storage, network, version, and failure behaviors represented?",
  ],
  journey: [
    "User journeys",
    "Individual functions can pass while a user's complete task is broken.",
    "Exercise a representative task through the application.",
    "Does the journey cover the actual user goal and failure path, and are results stable enough to block delivery?",
  ],
  accessibility: [
    "Accessibility checks",
    "A change can make the application unusable with a keyboard or assistive technology.",
    "Check supported accessibility rules and document manual review coverage.",
    "What requires keyboard, screen-reader, or human review beyond automated checks?",
  ],
  security: [
    "Security checks",
    "A change can introduce vulnerable dependencies or exploitable behavior.",
    "Run checks matched to the affected threat surface and inspect tool scope and findings.",
    "Which threat does this check address, and which threats remain untested?",
  ],
  mutation: [
    "Mutation tests",
    "Tests can pass even when they would not detect incorrect behavior.",
    "Introduce controlled faults and measure which tests detect them.",
    "Are surviving mutations meaningful faults or equivalent behavior, and is the extra runtime justified here?",
  ],
  formal: [
    "Formal checks",
    "Examples alone may be insufficient for a critical invariant.",
    "Check a stated property under explicit modeling assumptions.",
    "Does the model match the implementation, and which assumptions fall outside the proof?",
  ],
  human: [
    "Owner review",
    "Automated evidence cannot decide whether the change meets the owner's intent and acceptable risk.",
    "Require a passing review record from an eligible reviewer other than the author, bound to this revision and policy.",
    "Who can accept the remaining uncertainty, and what evidence do they need to make that decision?",
  ],
};

/** Explanations of implemented semantics, never inferred selection justifications. */
export function explainGuardrails(factory: Factory): Guardrail[] {
  const f = factory.fence;
  const scope: Guardrail["group"] = "Scope and loops";
  const evidence: Guardrail["group"] = "Evidence and authority";
  const rule = (
    id: string,
    name: string,
    group: Guardrail["group"],
    setting: string,
    risk: string,
    mechanism: string,
    tradeoff: string,
    reconsider: string,
    source: string,
  ): Guardrail => ({
    id,
    name,
    group,
    setting,
    risk,
    mechanism,
    tradeoff,
    reconsider,
    source,
  });
  return [
    rule(
      "paths",
      "Change scope",
      scope,
      `Allow: ${f.allowedPathPrefixes.join(", ")}. Deny: ${f.deniedPathPrefixes.join(", ") || "no additional paths"}.`,
      "A small feature request can expand into build, deployment, secrets, or unrelated application changes.",
      "Reject declared files outside the allow list or inside the deny list. The controller must also check actual writes and enforce filesystem permissions.",
      "A legitimate fix may need a file outside this boundary. Narrow scope can therefore stop useful work.",
      "Trace the acceptance criteria to the files that must change. If a denied file is necessary, review the added risk and qualify a new policy before another run.",
      "fence.allowedPathPrefixes / fence.deniedPathPrefixes",
    ),
    rule(
      "repository",
      "Repository scope",
      scope,
      f.repositories.join(", "),
      "The harness could make changes in an application whose owner has not agreed to this process.",
      "Require the run's repository label to match an allowed repository exactly; the host must bind that label to the actual checkout.",
      "Cross-repository fixes need an explicit scope decision and coordinated verification.",
      "Which repositories actually own the affected behavior and consumers? Name the owners before adding another repository.",
      "fence.repositories",
    ),
    rule(
      "file-limit",
      "Change size",
      scope,
      `At most ${f.maxFiles} changed files per attempt`,
      "A growing diff can exceed the scope a reviewer can reliably assess.",
      "Block when the number of declared changed files exceeds the configured limit.",
      "File count is a rough proxy: one file can contain a large risky change, while a safe rename can affect many files.",
      `Why is ${f.maxFiles} the right limit for this task? Compare expected touched files, diff size, ownership, and previous review outcomes.`,
      "fence.maxFiles",
    ),
    rule(
      "attempt-limit",
      "Retry budget",
      scope,
      `At most ${f.maxAttempts} attempts`,
      "Repeated autonomous repair can consume resources and keep changing code without resolving the underlying problem.",
      "Reject an attempt number above the limit. The controller must count attempts durably and decide which failures are eligible for retry.",
      "A low limit can stop a recoverable failure; a high limit can prolong an ineffective loop. This count is not a time or cost budget.",
      `Why allow ${f.maxAttempts} attempts? Inspect failure causes and improvement between attempts. Define when to stop for a human, not just when to retry.`,
      "fence.maxAttempts",
    ),
    rule(
      "qualification",
      "Policy qualification",
      evidence,
      factory.status,
      "An experimental policy could be treated as approved operating authority.",
      "Block policies marked draft. A qualified flag is only a local assertion; the host must verify who authorized it.",
      "Qualification adds a review step when changing the process.",
      "Who is accountable for this policy, and where is the authorization recorded? Saving a curation draft does not qualify it.",
      "status",
    ),
    rule(
      "policy-binding",
      "Policy version",
      evidence,
      "Exact policy fingerprint required",
      "Evidence collected under weaker or different rules could be reused after the rules change.",
      "Require both the run and its evidence to name the current factory digest.",
      "Any policy edit changes its fingerprint and requires appropriately bound evidence.",
      "Does the evidence actually satisfy the revised policy? Do not relabel old results to make the fingerprint match.",
      "run.factoryDigest / evidence.factoryDigest",
    ),
    rule(
      "revision",
      "Code revision",
      evidence,
      "Evidence must match the run revision",
      "Passing tests for yesterday's code could be offered as proof for today's change.",
      "Require evidence revision labels to equal the run revision. The host must verify the checked bytes and artifacts.",
      "Changed code needs new evidence even if the edit appears small.",
      "Can the verifier identify exactly what code it checked, including uncommitted changes?",
      "evidence.revision",
    ),
    rule(
      "freshness",
      "Evidence age",
      evidence,
      `At most ${f.maxEvidenceAgeHours} hours old; future timestamps rejected`,
      "Old results may no longer represent dependencies, configuration, or operating conditions.",
      "Measure age against the explicit evaluation time; reject evidence older than the limit or recorded in the future.",
      "Freshness checks can force expensive reruns of stable tests. A recent timestamp alone does not prove the environment is current.",
      `What can change within ${f.maxEvidenceAgeHours} hours? Choose this window using dependency volatility, environment stability, and rerun cost.`,
      "fence.maxEvidenceAgeHours",
    ),
    rule(
      "producers",
      "Evidence producers",
      evidence,
      f.producers.join(", "),
      "Untrusted or self-reported results could be accepted as independent verification.",
      "Accept non-human evidence only from configured producer labels. In verification stages the producer must differ from the author. Labels are not authenticated by the evaluator.",
      "A separate verifier requires maintained infrastructure and access to reproduce the checks.",
      "How does the host authenticate this producer and prevent the implementing agent from rewriting its tests or results?",
      "fence.producers / verify-stage independence",
    ),
    rule(
      "reviewers",
      "Eligible reviewers",
      evidence,
      f.reviewers.join(", "),
      "An author could approve their own work or someone without ownership could accept its risk.",
      "Accept human evidence only from configured reviewer labels other than the author. Identity and authority must be checked by the host.",
      "An unavailable reviewer can delay the handoff; a broad list can dilute accountability.",
      "Who owns the application and the affected interfaces? Check delegation and availability without removing independent review.",
      "fence.reviewers",
    ),
    rule(
      "stage-order",
      "Stage progression",
      scope,
      factory.stages.map((s) => s.name).join(" → "),
      "Work can appear complete while an earlier prerequisite is still unresolved.",
      "A failed fence or stage keeps later stages waiting. This evaluates progression; the host controls which commands actually execute.",
      "Strict order can delay independent work. A passing stage only means its reported checks met this policy.",
      "Which dependencies are real prerequisites? If checks run early or in parallel, how will the controller still enforce the handoff order?",
      "stages (ordered)",
    ),
    ...Array.from(new Set(factory.stages.flatMap((s) => s.checks))).map(
      (kind) => {
        const [name, risk, mechanism, reconsider] = checks[kind];
        const stages = factory.stages.filter((s) => s.checks.includes(kind));
        return rule(
          `check:${kind}`,
          name,
          "Required checks",
          `Required in: ${stages.map((s) => s.name).join(", ")}`,
          risk,
          `${mechanism} The evaluator checks the reported result and evidence eligibility; it does not run or inspect the test itself.`,
          kind === "human"
            ? "Human review requires time and context. A review label is not a substitute for an accountable decision."
            : "Each required check adds runtime and maintenance. A passing result covers only what the configured check actually exercises.",
          reconsider,
          stages.map((s) => `stages.${s.id}.checks: ${kind}`).join("; "),
        );
      },
    ),
  ];
}

const prose = z.string().trim().min(1).max(6000);
export const GuardrailReviewSchema = z
  .object({
    version: z.literal(1),
    factoryDigest: z.string().regex(/^[a-f0-9]{64}$/),
    ruleId: z.string().min(1).max(100),
    disposition: z.enum(["keep", "change", "remove", "investigate"]),
    reviewer: z.string().trim().min(1).max(200),
    rationale: prose,
    basis: prose,
    tradeoff: prose,
    proposal: z.string().trim().max(6000),
    recordedAt: z.string().datetime(),
  })
  .strict()
  .refine((r) => r.disposition !== "change" || r.proposal.length > 0, {
    message: "Describe the proposed change.",
    path: ["proposal"],
  });
export type GuardrailReview = z.infer<typeof GuardrailReviewSchema>;
export function readGuardrailReview(
  raw: string,
  factoryDigest: string,
  ruleId: string,
): GuardrailReview {
  if (raw.length > 50000) throw new Error("Curation draft exceeds size limit.");
  const review = GuardrailReviewSchema.parse(JSON.parse(raw));
  if (review.factoryDigest !== factoryDigest || review.ruleId !== ruleId)
    throw new Error("Curation draft belongs to a different policy or rule.");
  return review;
}
export const reviewStorageKey = (fingerprint: string, ruleId: string) =>
  `factory-guardrail-review-v1:${fingerprint}:${ruleId}`;

export function reviewMarkdown(
  review: GuardrailReview,
  rule: Guardrail,
): string {
  const safe = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/([\\`*_{}[\]()#+.!|~-])/g, "\\$1");
  return `# Guardrail review: ${safe(rule.name)}\n\nLocal human-authored draft. Not an approval or a policy change. Sources and reviewer identity are not verified.\n\nPolicy fingerprint: ${review.factoryDigest}\n\nRule: ${safe(review.ruleId)}\n\nCurrent setting: ${safe(rule.setting)}\n\nReviewer (self-reported): ${safe(review.reviewer)}\n\nRecorded: ${review.recordedAt}\n\nRecommendation: ${review.disposition}\n\n## Reason for this recommendation\n\n${safe(review.rationale)}\n\n## Supporting evidence or evidence needed\n\n${safe(review.basis)}\n\n## Cost and accepted uncertainty\n\n${safe(review.tradeoff)}\n\n## Proposed policy change\n\n${safe(review.proposal || "None recorded.")}\n`;
}
