import {
  CorpusSchema,
  type Observation,
  type Factory,
  type Run,
} from "./schema";
import { digest } from "./factory";

const records: Observation[] = [];
const intents = [
  "api-change",
  "api-change",
  "api-change",
  "api-change",
  "api-change",
  "ui-change",
  "ui-change",
  "ui-change",
  "business-rule",
  "business-rule",
  "dependency-update",
] as const;
const repos = [
  "policy-service",
  "billing-service",
  "notification-service",
  "policy-service",
  "gateway",
  "customer-portal",
  "design-system",
  "customer-portal",
  "policy-service",
  "billing-service",
  "gateway",
];
intents.forEach((intent, i) => {
  const activities = [
    "intake",
    "design",
    "implement",
    "review",
    "verify",
    "release",
  ] as const;
  activities.forEach((activity, j) => {
    if (
      intent === "dependency-update" &&
      ["design", "verify", "release"].includes(activity)
    )
      return;
    const source =
      j === 0
        ? "jira"
        : j === 1
          ? intent === "ui-change"
            ? "figma"
            : "glean"
          : "github";
    const team =
      j === 0
        ? "Product operations"
        : j === 1
          ? "Platform architecture"
          : j === 4
            ? "Quality engineering"
            : "Application engineering";
    records.push({
      id: `obs-${i}-${j}`,
      source,
      locator: `demo://${source}/${repos[i]}/${i + 100}/${activity}`,
      title: `${activity[0].toUpperCase() + activity.slice(1)} · ${intent.replaceAll("-", " ")} ${i + 1}`,
      excerpt:
        j === 1
          ? "Review the contract with consumers before implementation. Preserve backwards compatibility."
          : j === 4
            ? "Exercise happy path, invalid input, and retry behavior against the change revision."
            : `Recorded ${activity} for the ${repos[i]} change. Synthetic teaching example.`,
      observedAt: `2026-11-${String(10 + i).padStart(2, "0")}T${String(9 + j).padStart(2, "0")}:00:00Z`,
      revision: `demo-rev-${i}`,
      repository: repos[i],
      team,
      workItem: `DEMO-${i + 100}`,
      intent,
      activity,
      authority: j === 1 ? "approved" : "observed",
      tags: [],
      contradicts: [],
    });
  });
  if ([0, 1, 2, 5].includes(i))
    records.push({
      id: `correction-${i}`,
      source: "github",
      locator: `demo://github/${repos[i]}/review/${i}`,
      title:
        i === 5
          ? "Missing keyboard path"
          : "Consumer contract changed without compatibility check",
      excerpt:
        i === 5
          ? "The dialog cannot be closed from the keyboard."
          : "The provider changed a response field that a consumer still reads. Add a consumer contract regression.",
      observedAt: `2026-11-${String(10 + i).padStart(2, "0")}T16:00:00Z`,
      revision: `demo-rev-${i}`,
      repository: repos[i],
      team: "Quality engineering",
      workItem: `DEMO-${i + 100}`,
      intent,
      activity: "correction",
      authority: "observed",
      tags: [
        i === 5 ? "failure:keyboard-navigation" : "failure:breaking-contract",
      ],
      contradicts: i === 2 ? ["obs-2-1"] : [],
    });
});
export const demoCorpus = CorpusSchema.parse({
  version: 1,
  name: "Customer services ecosystem",
  mode: "demo",
  expectedRepositories: 27,
  records,
});
export const demoTime = "2026-12-04T15:00:00Z";
export async function demoRun(
  factory: Factory,
  scenario: "missing" | "passing" | "stale" | "outside" = "missing",
): Promise<Run> {
  const factoryDigest = await digest(factory);
  const evidence: Run["evidence"] = [];
  for (const stage of factory.stages)
    for (const kind of stage.checks) {
      if (scenario === "missing" && kind === "contract") continue;
      evidence.push({
        id: `demo-${stage.id}-${kind}`,
        stage: stage.id,
        kind,
        result: "pass",
        revision:
          scenario === "stale" && kind === "unit"
            ? "old-revision"
            : "demo-head",
        factoryDigest,
        producer:
          kind === "human"
            ? factory.fence.reviewers[0]
            : factory.fence.producers[0],
        recordedAt: demoTime,
        artifact: `demo://evidence/${stage.id}/${kind}`,
        artifactDigest: await digest({ stage: stage.id, kind }),
        summary:
          "Synthetic passing result for teaching. No application tests were executed.",
      });
    }
  return {
    id: `demo-${scenario}`,
    factoryDigest,
    repository: factory.fence.repositories[0],
    revision: "demo-head",
    author: "demo-implementer",
    attempt: 1,
    changedFiles:
      scenario === "outside"
        ? ["infra/production.tf"]
        : ["src/handler.ts", "tests/handler.test.ts"],
    evidence,
  };
}
