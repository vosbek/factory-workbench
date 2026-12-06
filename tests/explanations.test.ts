import { describe, expect, it } from "vitest";
import { demoCorpus, demoRun, demoTime } from "../src/core/demo";
import { discover } from "../src/core/discovery";
import { draftFactory, evaluate } from "../src/core/factory";
import {
  conflictsFor,
  explainCandidate,
  explainEvaluation,
  relatedHistory,
} from "../src/core/explanations";

describe("source-based human explanations", () => {
  it("orders different timezone offsets by actual time for history and inferred handoffs", () => {
    const records = demoCorpus.records
      .slice(0, 2)
      .map((record, index) => ({
        ...record,
        observedAt:
          index === 0 ? "2026-11-10T09:00:00+02:00" : "2026-11-10T08:00:00Z",
      }));
    const corpus = { ...demoCorpus, records };
    expect(
      relatedHistory(corpus, records[0]).map((record) => record.id),
    ).toEqual(records.map((record) => record.id));
    const candidate = discover(corpus)[0];
    expect(candidate.handoffs[0].from).toBe(records[0].team);
    expect(candidate.handoffs[0].to).toBe(records[1].team);
    records[1].observedAt = "2026-11-10T07:00:00Z";
    expect(discover(corpus)[0].handoffs).toEqual([]);
  });
  it("finds explicit contradictions from either endpoint without inventing a winner", () => {
    const outgoing = conflictsFor(demoCorpus, ["correction-2"]);
    const incoming = conflictsFor(demoCorpus, ["obs-2-1"]);
    expect(incoming).toEqual(outgoing);
    expect(incoming).toHaveLength(1);
    expect(incoming[0].source.id).toBe("correction-2");
    expect(incoming[0].target.id).toBe("obs-2-1");
    expect(conflictsFor(demoCorpus, ["obs-0-0"])).toEqual([]);
  });
  it("separates group-level activity coverage from missing activities on each work item", () => {
    const ids = [
      "obs-0-0",
      "obs-1-1",
      "obs-2-2",
      "obs-3-3",
      "obs-4-4",
      "obs-0-5",
    ];
    const corpus = {
      ...demoCorpus,
      records: demoCorpus.records.filter((record) => ids.includes(record.id)),
    };
    const candidate = discover(corpus)[0];
    expect(candidate.coverage).toBe(100);
    const review = explainCandidate(corpus, candidate);
    expect(review.workItems).toHaveLength(5);
    expect(review.workItems.every((item) => item.missing.length > 0)).toBe(
      true,
    );
    expect(review.records.map((record) => record.id).sort()).toEqual(
      ids.sort(),
    );
  });
  it("prioritizes explicit conflicts and keeps history within the work item in timestamp order", () => {
    const candidate = discover(demoCorpus)[0];
    expect(explainCandidate(demoCorpus, candidate).decision).toContain(
      "conflicting records",
    );
    const record = demoCorpus.records.find(
      (item) => item.id === "correction-2",
    )!;
    const history = relatedHistory(demoCorpus, record);
    expect(history.every((item) => item.workItem === record.workItem)).toBe(
      true,
    );
    expect(history.map((item) => item.observedAt)).toEqual(
      history.map((item) => item.observedAt).sort(),
    );
    expect(history.at(-1)?.id).toBe("correction-2");
  });
  it("explains scope rejection, missing verification, owner review, and passing evidence separately", async () => {
    const factory = {
      ...draftFactory(discover(demoCorpus)[0]),
      status: "qualified" as const,
    };
    const outside = await evaluate(
      factory,
      await demoRun(factory, "outside"),
      demoTime,
    );
    expect(explainEvaluation(outside).target).toBe("fence");
    const missing = await evaluate(
      factory,
      await demoRun(factory, "missing"),
      demoTime,
    );
    expect(explainEvaluation(missing).target).toBe("checks");
    const run = await demoRun(factory, "passing");
    const passed = await evaluate(factory, run, demoTime);
    expect(explainEvaluation(passed).title).toBe("Reported gates satisfied");
    expect(explainEvaluation(passed).next).toContain(
      "does not merge or deploy",
    );
    const waiting = await evaluate(
      factory,
      {
        ...run,
        evidence: run.evidence.filter((item) => item.kind !== "human"),
      },
      demoTime,
    );
    expect(explainEvaluation(waiting).title).toBe("Owner review required");
    expect(explainEvaluation(waiting).reason).toContain(
      "Missing human evidence",
    );
    expect(explainEvaluation(missing).title).not.toBe(
      explainEvaluation(waiting).title,
    );
  });
  it("does not call a failed review an approval or a waiting stage a completed one", async () => {
    const factory = {
      ...draftFactory(discover(demoCorpus)[0]),
      status: "qualified" as const,
    };
    const run = await demoRun(factory, "passing");
    run.evidence = run.evidence.map((item) =>
      item.kind === "human" ? { ...item, result: "fail" } : item,
    );
    const failedReview = await evaluate(factory, run, demoTime);
    expect(explainEvaluation(failedReview).title).toBe("Owner review required");
    expect(explainEvaluation(failedReview).reason).toContain(
      "failed or unexecuted",
    );
    const unqualified = await evaluate(
      { ...factory, status: "draft" },
      run,
      demoTime,
    );
    expect(explainEvaluation(unqualified).title).toBe(
      "Policy blocks this attempt",
    );
  });
});
