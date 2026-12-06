import { CorpusSchema, type Corpus, type Observation } from "./schema";

export const intentNames = {
  "api-change": "API contract change",
  "business-rule": "Business rule change",
  "ui-change": "UI feature change",
  "dependency-update": "Dependency upgrade",
  incident: "Incident recovery",
  unknown: "Unclassified work",
};
export interface Candidate {
  id: string;
  name: string;
  intent: Observation["intent"];
  occurrences: number;
  repositories: string[];
  teams: string[];
  evidenceRefs: string[];
  contradictions: string[];
  handoffs: {
    from: string;
    to: string;
    count: number;
    evidenceRefs: string[];
  }[];
  coverage: number;
  gaps: string[];
  status: "candidate" | "contested";
}
const sorted = (xs: string[]) => [...new Set(xs)].sort();
export function discover(input: Corpus): Candidate[] {
  const corpus = CorpusSchema.parse(input);
  const groups = new Map<Observation["intent"], Observation[]>();
  for (const r of corpus.records) {
    if (r.intent === "unknown" || r.activity === "inventory") continue;
    groups.set(r.intent, [...(groups.get(r.intent) ?? []), r]);
  }
  return [...groups.entries()]
    .map(([intent, records]) => {
      const work = new Map<string, Observation[]>();
      for (const r of records)
        work.set(r.workItem, [...(work.get(r.workItem) ?? []), r]);
      const edges = new Map<string, Candidate["handoffs"][number]>();
      for (const observations of work.values()) {
        const steps = observations
          .filter((r) => r.activity !== "correction")
          .sort(
            (a, b) =>
              Date.parse(a.observedAt) - Date.parse(b.observedAt) ||
              a.id.localeCompare(b.id),
          );
        const seen = new Set<string>();
        for (let i = 1; i < steps.length; i++) {
          const a = steps[i - 1],
            b = steps[i];
          if (
            a.team === b.team ||
            Date.parse(a.observedAt) === Date.parse(b.observedAt)
          )
            continue;
          const key = JSON.stringify([a.team, b.team]);
          const edge = edges.get(key) ?? {
            from: a.team,
            to: b.team,
            count: 0,
            evidenceRefs: [],
          };
          if (!seen.has(key)) edge.count++;
          seen.add(key);
          edge.evidenceRefs.push(a.id, b.id);
          edges.set(key, edge);
        }
      }
      const stages = [
        "intake",
        "design",
        "implement",
        "review",
        "verify",
        "release",
      ];
      const present = new Set(records.map((r) => r.activity));
      const gaps = stages
        .filter((s) => !present.has(s as Observation["activity"]))
        .map((s) => `No ${s} observation`);
      if (work.size < 3)
        gaps.push("Fewer than 3 distinct work items; validate recurrence");
      if (!records.some((r) => r.authority === "approved"))
        gaps.push(
          "No source marked as an approved decision; confirm authority",
        );
      const refs = new Set(records.map((r) => r.id));
      const contradictions = sorted(
        corpus.records
          .filter(
            (r) =>
              r.contradicts.some((ref) => refs.has(ref)) ||
              (refs.has(r.id) && r.contradicts.length > 0),
          )
          .map((r) => r.id),
      );
      return {
        id: intent,
        name: intentNames[intent],
        intent,
        occurrences: work.size,
        repositories: sorted(records.map((r) => r.repository)),
        teams: sorted(records.map((r) => r.team)),
        evidenceRefs: sorted(records.map((r) => r.id)),
        contradictions,
        handoffs: [...edges.values()]
          .map((e) => ({ ...e, evidenceRefs: sorted(e.evidenceRefs) }))
          .sort(
            (a, b) =>
              b.count - a.count ||
              a.from.localeCompare(b.from) ||
              a.to.localeCompare(b.to),
          ),
        coverage: Math.round(
          (stages.filter((s) => present.has(s as Observation["activity"]))
            .length /
            stages.length) *
            100,
        ),
        gaps,
        status: contradictions.length
          ? ("contested" as const)
          : ("candidate" as const),
      };
    })
    .sort((a, b) => b.occurrences - a.occurrences || a.id.localeCompare(b.id));
}

export function assess(input: Corpus) {
  const corpus = CorpusSchema.parse(input);
  return sorted(corpus.records.map((r) => r.repository)).map((repository) => {
    const records = corpus.records.filter((r) => r.repository === repository);
    const dimensions = [
      {
        id: "ownership",
        name: "Named owner",
        refs: records.filter((r) => r.team !== "unknown"),
      },
      {
        id: "intent",
        name: "Work intake",
        refs: records.filter((r) => r.activity === "intake"),
      },
      {
        id: "decisions",
        name: "Approved decisions",
        refs: records.filter((r) => r.authority === "approved"),
      },
      {
        id: "verification",
        name: "Verification observations",
        refs: records.filter((r) => r.activity === "verify"),
      },
      {
        id: "learning",
        name: "Corrections captured",
        refs: records.filter((r) => r.activity === "correction"),
      },
    ].map((d) => ({
      id: d.id,
      name: d.name,
      status: d.refs.length ? "observed" : "unknown",
      evidenceRefs: d.refs.map((r) => r.id),
    }));
    return {
      repository,
      teams: sorted(records.map((r) => r.team)),
      dimensions,
      observed: dimensions.filter((d) => d.status === "observed").length,
    };
  });
}

export function garden(input: Corpus) {
  const corpus = CorpusSchema.parse(input);
  const groups = new Map<string, Observation[]>();
  for (const r of corpus.records.filter((r) => r.activity === "correction")) {
    for (const tag of sorted(r.tags.filter((t) => t.startsWith("failure:"))))
      groups.set(tag, [...(groups.get(tag) ?? []), r]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([tag, records]) => ({
      id: tag,
      title: `Prevent ${tag.slice(8).replaceAll("-", " ")}`,
      status: "proposed" as const,
      occurrences: new Set(records.map((r) => r.workItem)).size,
      evidenceRefs: records.map((r) => r.id).sort(),
      recommendation:
        "Reproduce the correction, find the governing decision, then encode the smallest executable constraint.",
      qualification: [
        "Confirm scope with the owning team",
        "Add a failing counterexample",
        "Add a valid example that remains allowed",
        "Replay historical changes and measure false positives",
        "Review the policy diff before promotion",
      ],
    }));
}
