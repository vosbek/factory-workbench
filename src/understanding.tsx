import type { Candidate } from "./core/discovery";
import type { Corpus, Factory, Observation } from "./core/schema";
import {
  conflictsFor,
  explainCandidate,
  relatedHistory,
} from "./core/explanations";
import { explainGuardrails } from "./core/guardrails";
import "./understanding.css";

type Sources = { corpus: Corpus; onEvidence: (id: string) => void };

function SourceButton({
  record,
  onEvidence,
}: {
  record: Observation;
  onEvidence: Sources["onEvidence"];
}) {
  return (
    <button
      type="button"
      className="text-button"
      onClick={() => onEvidence(record.id)}
    >
      {record.title} <span className="u-source-id">{record.id}</span>
    </button>
  );
}

export function ConflictList({
  corpus,
  ids,
  onEvidence,
}: Sources & { ids: string[] }) {
  const conflicts = conflictsFor(corpus, ids);
  if (!conflicts.length) return null;
  return (
    <section className="u-conflicts" aria-label="Conflicting evidence">
      <h3>Conflicting evidence</h3>
      <p>
        These records explicitly reference a contradiction. Review both
        statements; the workbench does not decide which is correct.
      </p>
      {conflicts.slice(0, 20).map(({ source, target }) => (
        <div className="u-conflict" key={`${source.id}:${target.id}`}>
          <div>
            <strong>Recorded statement</strong>
            <blockquote>{target.excerpt}</blockquote>
            <SourceButton record={target} onEvidence={onEvidence} />
          </div>
          <div>
            <strong>Record challenging it</strong>
            <blockquote>{source.excerpt}</blockquote>
            <SourceButton record={source} onEvidence={onEvidence} />
          </div>
        </div>
      ))}
      {conflicts.length > 20 && (
        <p>
          Showing 20 of {conflicts.length} explicit links. The full set is in
          the observations export.
        </p>
      )}
    </section>
  );
}

export function CandidateUnderstanding({
  corpus,
  candidate,
  onEvidence,
}: Sources & { candidate: Candidate }) {
  const review = explainCandidate(corpus, candidate);
  return (
    <div className="understanding">
      <section className="u-decision" aria-label="Process review">
        <h3>Decision for the process owner</h3>
        <p>{review.decision}</p>
        <dl className="u-facts">
          <div>
            <dt>Why it was grouped</dt>
            <dd>
              {review.records.length} observations share the declared intent{" "}
              <strong>{candidate.intent.replaceAll("-", " ")}</strong>, across{" "}
              {review.workItems.length} distinct work items. The grouping does
              not establish that every item follows the same process.
            </dd>
          </div>
          <div>
            <dt>Teams named in the records</dt>
            <dd>
              {candidate.teams.join(", ")}. A designated process owner has not
              been established by this analysis.
            </dd>
          </div>
          <div>
            <dt>What is still uncertain</dt>
            <dd>
              {candidate.gaps.length
                ? candidate.gaps.join(". ") + "."
                : "All six activity types occur somewhere in the group. That does not prove complete records for every work item, successful outcomes, or safe automation."}
            </dd>
          </div>
        </dl>
      </section>
      <ConflictList
        corpus={corpus}
        ids={candidate.evidenceRefs}
        onEvidence={onEvidence}
      />
      <section>
        <h3>Work items behind the pattern</h3>
        <p>
          Read across a row to see which activities were recorded. Missing
          records do not prove that the work was skipped.
        </p>
        <p className="u-note u-mobile-table-hint">
          Scroll the table horizontally to inspect gaps and source records.
        </p>
        <div
          className="u-table-scroll"
          role="region"
          aria-label="Work-item coverage table"
          tabIndex={0}
        >
          <table className="u-table">
            <caption className="sr-only">
              Evidence coverage by work item
            </caption>
            <thead>
              <tr>
                <th>Work item / repository</th>
                <th>Recorded activities</th>
                <th>Missing activities</th>
                <th>Sources</th>
              </tr>
            </thead>
            <tbody>
              {review.workItems.slice(0, 20).map((item) => (
                <tr key={item.id}>
                  <th scope="row">
                    {item.id}
                    <small>
                      {[
                        ...new Set(
                          item.records.map((record) => record.repository),
                        ),
                      ].join(", ")}
                    </small>
                  </th>
                  <td>{item.observed.join(", ") || "None"}</td>
                  <td>
                    {item.missing.join(", ") ||
                      "None in this six-activity checklist"}
                  </td>
                  <td>
                    <details>
                      <summary>{item.records.length} records</summary>
                      {item.records.slice(0, 20).map((record) => (
                        <SourceButton
                          key={record.id}
                          record={record}
                          onEvidence={onEvidence}
                        />
                      ))}
                      {item.records.length > 20 && (
                        <p>First 20 records shown.</p>
                      )}
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="u-note">
          Activities use a fixed checklist order, not measured execution order.
          {review.workItems.length > 20
            ? ` Showing 20 of ${review.workItems.length} work items.`
            : ""}
        </p>
      </section>
      <section>
        <h3>Possible handoffs</h3>
        <p>
          Consecutive observations from different teams suggest these handoffs.
          Timing alone cannot establish a dependency or approval.
        </p>
        {candidate.handoffs.length ? (
          <ul className="u-handoffs">
            {candidate.handoffs.map((handoff) => (
              <li key={`${handoff.from}:${handoff.to}`}>
                <strong>
                  {handoff.from} → {handoff.to}
                </strong>
                <span>{handoff.count} distinct work items</span>
                <details>
                  <summary>Inspect supporting records</summary>
                  {handoff.evidenceRefs.slice(0, 20).map((id) => {
                    const record = corpus.records.find((r) => r.id === id);
                    return record ? (
                      <SourceButton
                        key={id}
                        record={record}
                        onEvidence={onEvidence}
                      />
                    ) : null;
                  })}
                  {handoff.evidenceRefs.length > 20 && (
                    <p>
                      Showing 20 of {handoff.evidenceRefs.length} references.
                    </p>
                  )}
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <p>No cross-team sequence was inferred.</p>
        )}
      </section>
      <p className="u-note">
        Creating a factory draft copies a starter workflow. It does not approve
        this process or derive an executable workflow from these observations.
      </p>
    </div>
  );
}

export function FactoryUnderstanding({ factory }: { factory: Factory }) {
  const rules = explainGuardrails(factory);
  return (
    <section className="understanding u-factory" aria-label="Factory overview">
      <div className="u-decision">
        <h2>{factory.name}</h2>
        <p>{factory.purpose}</p>
        <dl className="u-facts">
          <div>
            <dt>Decision required</dt>
            <dd>
              {factory.status === "draft"
                ? "This is a draft. The owner needs to review stage responsibilities, evidence requirements, and guardrail rationale before qualification."
                : "This policy is marked qualified. The host must establish who authorized it; this flag alone is not authenticated approval."}
            </dd>
          </div>
          <div>
            <dt>Configured owner</dt>
            <dd>{factory.owner}</dd>
          </div>
          <div>
            <dt>Change boundary</dt>
            <dd>
              Repositories: {factory.fence.repositories.join(", ")}. Allowed
              paths: {factory.fence.allowedPathPrefixes.join(", ")}. Denied
              paths:{" "}
              {factory.fence.deniedPathPrefixes.join(", ") || "none configured"}
              .
            </dd>
          </div>
          <div>
            <dt>Stop conditions</dt>
            <dd>
              More than {factory.fence.maxFiles} changed files, an attempt above{" "}
              {factory.fence.maxAttempts}, an out-of-scope change, or a failed
              evidence gate blocks progression. The host must enforce actual
              writes and count attempts.
            </dd>
          </div>
        </dl>
      </div>
      <h2>Responsibilities and required evidence</h2>
      <p>
        Stages are evaluated in this order. A blocked stage keeps later stages
        waiting. Each evidence item must match the code revision and policy,
        come from an eligible producer, and be no older than{" "}
        {factory.fence.maxEvidenceAgeHours} hours.
      </p>
      <ol className="u-stage-list">
        {factory.stages.map((stage, index) => (
          <li key={stage.id}>
            <div>
              <h3>{stage.name}</h3>
              <span className="u-note">Responsible role: {stage.owner}</span>
            </div>
            <p>{stage.instruction}</p>
            <p>
              <strong>Evidence required: </strong>
              {stage.checks
                .map(
                  (kind) =>
                    rules.find((rule) => rule.id === `check:${kind}`)!.name,
                )
                .join(", ")}
              .
            </p>
            <p className="u-note">
              {index === factory.stages.length - 1
                ? "When all required evidence passes, the evaluator reports readiness for handoff. The host controls release."
                : `When this stage passes, the next evaluated stage is ${factory.stages[index + 1].name}.`}
            </p>
          </li>
        ))}
      </ol>
      <a href="#factory-guardrails">Review why each guardrail is included</a>
    </section>
  );
}

export function EvidenceUnderstanding({
  corpus,
  record,
  candidates,
  onEvidence,
  onCandidate,
}: Sources & {
  record: Observation;
  candidates: Candidate[];
  onCandidate: (candidate: Candidate) => void;
}) {
  const related = candidates.filter(
    (candidate) =>
      candidate.evidenceRefs.includes(record.id) ||
      candidate.contradictions.includes(record.id),
  );
  const history = relatedHistory(corpus, record);
  return (
    <div className="understanding u-evidence-context">
      <h3>What this record contributes</h3>
      <p>
        This is a {record.activity} observation for{" "}
        <strong>{record.workItem}</strong> in {record.repository}. Its “
        {record.authority}” label is supplied by the source; the workbench has
        not authenticated that authority.
      </p>
      {related.length ? (
        <>
          <p>Used in these process reviews:</p>
          {related.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              className="text-button"
              onClick={() => onCandidate(candidate)}
            >
              {candidate.name}
            </button>
          ))}
        </>
      ) : (
        <p>No discovered process currently references this record.</p>
      )}
      <ConflictList corpus={corpus} ids={[record.id]} onEvidence={onEvidence} />
      <details>
        <summary>
          Related records for {record.workItem} ({history.length})
        </summary>
        <p>
          Sorted by recorded time. The sequence is context, not proof of
          causality.
        </p>
        <ol className="u-record-history">
          {history.slice(0, 20).map((item) => (
            <li key={item.id}>
              <time>{item.observedAt}</time>
              <SourceButton record={item} onEvidence={onEvidence} />
              <span>
                {item.team} · {item.activity}
                {item.id === record.id ? " · Selected record" : ""}
              </span>
            </li>
          ))}
        </ol>
        {history.length > 20 && (
          <p>
            Showing the first 20 records. Use the observations export for the
            complete history.
          </p>
        )}
      </details>
    </div>
  );
}

export function ProposalUnderstanding({
  corpus,
  ids,
  onEvidence,
}: Sources & { ids: string[] }) {
  const records = corpus.records.filter((record) => ids.includes(record.id));
  const items = new Set(records.map((record) => record.workItem));
  return (
    <div className="understanding">
      <div className="u-decision">
        <h3>Decision for the policy owner</h3>
        <p>
          Determine which check would catch these failures while allowing valid
          changes. A specific policy diff and completed validation are not
          included in this proposal.
        </p>
      </div>
      <h3>Why this proposal exists</h3>
      <p>
        {records.length} correction records across {items.size} distinct work
        items share a failure-category tag. The grouping supports investigation;
        it does not establish a common root cause.
      </p>
      <details open>
        <summary>Reported failures and source records</summary>
        {records.slice(0, 20).map((record) => (
          <div className="u-source-excerpt" key={record.id}>
            <blockquote>{record.excerpt}</blockquote>
            <SourceButton record={record} onEvidence={onEvidence} />
            <p className="u-note">
              {record.repository} · {record.workItem} · {record.team}
            </p>
          </div>
        ))}
        {!records.length && <p>No matching source records are available.</p>}
        {records.length > 20 && <p>Showing 20 of {records.length} records.</p>}
      </details>
      <p>
        <strong>Evidence needed before adoption: </strong>a failing example
        detected by the proposed rule, a valid example that remains allowed, and
        historical replay to measure false positives. The list below is a
        requirement, not a completed test result.
      </p>
    </div>
  );
}
