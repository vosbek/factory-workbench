import type { Candidate } from "./discovery";
import type { Evaluation } from "./factory";
import type { Corpus, Observation } from "./schema";

export const activityOrder = [
  "intake",
  "design",
  "implement",
  "review",
  "verify",
  "release",
] as const;

/** Explicit source links only: no semantic inference or inferred approval. */
export function conflictsFor(corpus: Corpus, ids: string[]) {
  const selected = new Set(ids);
  const records = new Map(corpus.records.map((record) => [record.id, record]));
  return corpus.records.flatMap((source) =>
    source.contradicts.flatMap((id) => {
      const target = records.get(id);
      return target && (selected.has(source.id) || selected.has(id))
        ? [{ source, target }]
        : [];
    }),
  );
}

export function explainCandidate(corpus: Corpus, candidate: Candidate) {
  const refs = new Set(candidate.evidenceRefs);
  const records = corpus.records.filter((record) => refs.has(record.id));
  const byWorkItem = new Map<string, Observation[]>();
  for (const record of records) {
    const group = byWorkItem.get(record.workItem) ?? [];
    group.push(record);
    byWorkItem.set(record.workItem, group);
  }
  const workItems = [...byWorkItem.keys()].sort().map((id) => {
    const related = byWorkItem.get(id)!;
    const observed = activityOrder.filter((activity) =>
      related.some((record) => record.activity === activity),
    );
    return {
      id,
      records: related,
      observed,
      missing: activityOrder.filter((activity) => !observed.includes(activity)),
    };
  });
  const conflicts = conflictsFor(corpus, candidate.evidenceRefs);
  const decision = conflicts.length
    ? "Resolve the conflicting records before qualifying this process."
    : candidate.gaps.length
      ? "Review the evidence gaps before qualifying this process."
      : "Confirm ownership, exceptions, and acceptance criteria with the team before qualification.";
  return { records, workItems, conflicts, decision };
}

export function relatedHistory(corpus: Corpus, record: Observation) {
  return corpus.records
    .filter((item) => item.workItem === record.workItem)
    .sort(
      (a, b) =>
        Date.parse(a.observedAt) - Date.parse(b.observedAt) ||
        a.id.localeCompare(b.id),
    );
}

/** Explain the selected evaluation, never substituting the run's eventual outcome. */
export function explainEvaluation(evaluation: Evaluation) {
  const fence = evaluation.fence.filter(
    (decision) => decision.status === "blocked",
  );
  const stage = evaluation.stages.find((item) => item.status === "blocked");
  const failed =
    stage?.checks.filter((check) => check.status === "blocked") ?? [];
  if (fence.length)
    return {
      title: "Policy blocks this attempt",
      reason: fence.map((decision) => decision.reason).join(" "),
      next: "Inspect the rejected rule and the actual diff. Correct the scope or request a reviewed policy change before another attempt.",
      target: "fence" as const,
    };
  if (stage) {
    const human = failed.some((check) => check.id === "human");
    return {
      title: human ? "Owner review required" : `${stage.name} needs attention`,
      reason:
        failed.map((check) => check.reason).join(" ") ||
        "This stage has not satisfied its required checks.",
      next: human
        ? "The owner must review the diff, acceptance criteria, and remaining uncertainty, then supply eligible review evidence for this revision and policy."
        : "Inspect the failed or missing evidence before deciding whether to repair the change, rerun verification, or escalate. Retry eligibility is listed under Next actions.",
      target: human ? ("actions" as const) : ("checks" as const),
    };
  }
  return {
    title: "Reported gates satisfied",
    reason:
      "The supplied evidence meets this policy at the recorded evaluation time.",
    next: "The host still needs to authenticate evidence and authorize handoff. This evaluation does not merge or deploy the change.",
    target: "actions" as const,
  };
}
