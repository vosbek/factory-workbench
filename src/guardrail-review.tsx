import { useEffect, useId, useState } from "react";
import { canonical, digest, type Evaluation } from "./core/factory";
import type { Factory, Run } from "./core/schema";
import type { Candidate } from "./core/discovery";
import {
  explainGuardrails,
  templateSelection,
  GuardrailReviewSchema,
  readGuardrailReview,
  reviewMarkdown,
  reviewStorageKey,
  type Guardrail,
  type GuardrailReview,
} from "./core/guardrails";
import "./guardrail-review.css";

type Props = {
  factory: Factory;
  evaluation?: Evaluation;
  run?: Run;
  onArtifact?: (path: string) => void;
  candidate?: Candidate;
};

export function GuardrailReviewPanel(props: Props) {
  const serialized = canonical(props.factory);
  const [binding, setBinding] = useState({
    serialized: "",
    fingerprint: "",
    error: "",
  });
  useEffect(() => {
    let active = true;
    void digest(JSON.parse(serialized))
      .then((fingerprint) => {
        if (active) setBinding({ serialized, fingerprint, error: "" });
      })
      .catch(() => {
        if (active)
          setBinding({
            serialized,
            fingerprint: "",
            error:
              "Cannot identify this policy version. Curation is unavailable.",
          });
      });
    return () => {
      active = false;
    };
  }, [serialized]);
  if (binding.serialized !== serialized)
    return <p role="status">Identifying policy version for review…</p>;
  if (binding.error) return <p role="alert">{binding.error}</p>;
  return (
    <BoundReview
      key={binding.fingerprint}
      {...props}
      fingerprint={binding.fingerprint}
    />
  );
}

function BoundReview({
  factory,
  fingerprint,
  evaluation,
  run,
  onArtifact,
  candidate,
}: Props & { fingerprint: string }) {
  const rules = explainGuardrails(factory);
  const [selectedId, setSelectedId] = useState("paths");
  const selected = rules.find((r) => r.id === selectedId) ?? rules[0];
  const titleId = useId();
  // An evaluation for a previous editor state must never describe the current policy.
  const boundEvaluation =
    evaluation?.factoryDigest === fingerprint ? evaluation : undefined;
  const boundRun = run?.factoryDigest === fingerprint ? run : undefined;
  return (
    <section className="guardrail-review" aria-labelledby={titleId}>
      <header className="gr-header">
        <h2 id={titleId}>Guardrail rationale</h2>
        <p>
          Review the risks, evidence, and costs behind the rules. Select a rule
          to examine or record a curation decision.
        </p>
        <span className="gr-policy">
          {factory.name} · Policy{" "}
          <code title={fingerprint}>{fingerprint.slice(0, 12)}</code>
        </span>
      </header>
      <label className="gr-mobile-picker">
        Select a guardrail
        <select
          value={selected.id}
          onChange={(event) => setSelectedId(event.target.value)}
        >
          {rules.map((rule) => (
            <option key={rule.id} value={rule.id}>
              {rule.name}
            </option>
          ))}
        </select>
      </label>
      <div className="gr-layout">
        <nav className="gr-rules" aria-label="Guardrails">
          {(
            [
              "Scope and loops",
              "Evidence and authority",
              "Required checks",
            ] as const
          ).map((group) => (
            <div key={group}>
              <h3>{group}</h3>
              {rules
                .filter((r) => r.group === group)
                .map((rule) => (
                  <button
                    type="button"
                    key={rule.id}
                    aria-current={rule.id === selected.id ? "true" : undefined}
                    onClick={() => setSelectedId(rule.id)}
                  >
                    {rule.name}
                  </button>
                ))}
            </div>
          ))}
        </nav>
        <RuleReview
          key={selected.id}
          rule={selected}
          fingerprint={fingerprint}
          factory={factory}
          evaluation={boundEvaluation}
          run={boundRun}
          onArtifact={onArtifact}
          candidate={candidate}
        />
      </div>
    </section>
  );
}

function RuleReview({
  rule,
  fingerprint,
  factory,
  evaluation,
  run,
  onArtifact,
  candidate,
}: Props & { rule: Guardrail; fingerprint: string }) {
  const formId = useId();
  const selection = templateSelection(factory, candidate, rule.id);
  const [loaded] = useState(() => {
    try {
      const raw = localStorage.getItem(reviewStorageKey(fingerprint, rule.id));
      return {
        review: raw
          ? readGuardrailReview(raw, fingerprint, rule.id)
          : undefined,
        error: "",
      };
    } catch {
      return {
        review: undefined,
        error:
          "The stored draft could not be read or did not match this policy. It has not been applied.",
      };
    }
  });
  const [saved, setSaved] = useState(loaded.review);
  const [fields, setFields] = useState({
    reviewer: loaded.review?.reviewer ?? "",
    disposition: loaded.review?.disposition ?? "investigate",
    rationale: loaded.review?.rationale ?? "",
    basis: loaded.review?.basis ?? "",
    tradeoff: loaded.review?.tradeoff ?? "",
    proposal: loaded.review?.proposal ?? "",
  });
  const [error, setError] = useState(loaded.error);
  const [notice, setNotice] = useState("");
  const edit = (name: keyof typeof fields, value: string) => {
    setFields((previous) => ({ ...previous, [name]: value }));
    setNotice("");
  };
  const kind = rule.id.startsWith("check:") ? rule.id.slice(6) : undefined;
  const decisions = kind
    ? evaluation?.stages.flatMap((stage) =>
        stage.checks
          .filter((c) => c.id === kind)
          .map((c) => ({
            ...c,
            context: `${stage.name} · Stage ${stage.status}`,
          })),
      )
    : evaluation?.fence
        .filter((d) => d.id === rule.id)
        .map((d) => ({ ...d, context: "Attempt scope evaluation" }));
  const evidence = kind
    ? (run?.evidence.filter((e) => e.kind === kind) ?? [])
    : [];
  function save() {
    const parsed = GuardrailReviewSchema.safeParse({
      ...fields,
      version: 1,
      factoryDigest: fingerprint,
      ruleId: rule.id,
      recordedAt: new Date().toISOString(),
    });
    if (!parsed.success) {
      setError(
        "Complete the reason, evidence, cost, and reviewer fields. A change recommendation also needs a proposed change.",
      );
      return;
    }
    try {
      localStorage.setItem(
        reviewStorageKey(fingerprint, rule.id),
        JSON.stringify(parsed.data),
      );
      setSaved(parsed.data);
      setError("");
      setNotice(
        "Draft saved in this browser for this policy version. Enforcement is unchanged.",
      );
    } catch {
      setError(
        "Browser storage is unavailable or full. Your entries remain in the form; the draft was not saved.",
      );
    }
  }
  function download(review: GuardrailReview) {
    const url = URL.createObjectURL(
      new Blob([reviewMarkdown(review, rule)], {
        type: "text/markdown;charset=utf-8",
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `guardrail-${rule.id.replace(":", "-")}-${fingerprint.slice(0, 12)}.md`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <article className="gr-detail" aria-label={`${rule.name} rationale`}>
      <h3>{rule.name}</h3>
      <p className="gr-setting">{rule.setting}</p>
      <section className="gr-selection">
        <h4>Why was this selected?</h4>
        {selection ? (
          <p>
            <strong>Template recommendation.</strong> {selection}
          </p>
        ) : (
          <p>
            <strong>Selection rationale not recorded.</strong> This policy
            specifies the setting but does not explain why its author chose it
            for this application.
          </p>
        )}
        <p className="gr-muted">
          A passing check shows compliance with the rule; it does not establish
          that the rule or threshold was a good choice.
        </p>
      </section>
      <h4 className="gr-guidance-label">
        Design guidance · explanation of the rule, not a recorded justification
      </h4>
      <dl className="gr-explanation">
        <div>
          <dt>Risk addressed</dt>
          <dd>{rule.risk}</dd>
        </div>
        <div>
          <dt>How it works</dt>
          <dd>{rule.mechanism}</dd>
        </div>
        <div>
          <dt>Cost and limits</dt>
          <dd>{rule.tradeoff}</dd>
        </div>
        <div>
          <dt>Before changing it</dt>
          <dd>{rule.reconsider}</dd>
        </div>
      </dl>
      <details className="gr-observations">
        <summary>Policy source and current attempt evidence</summary>
        <p>
          Configured at <code>{rule.source}</code>. Explanations describe the
          workbench evaluator in <code>src/core/factory.ts</code>.
        </p>
        {factory.evidenceRefs.length > 0 && (
          <p>
            {factory.evidenceRefs.length} discovery references are attached to
            this policy, but no per-rule justification links are recorded. These
            references alone do not justify this setting.
          </p>
        )}
        {decisions?.length ? (
          decisions.map((d, i) => (
            <p key={`${d.id}-${i}`}>
              <strong>
                {d.context} ·{" "}
                {d.status === "pass" ? "Reported pass" : "Blocked check"}.
              </strong>{" "}
              {d.reason}
            </p>
          ))
        ) : (
          <p>
            No separate decision for this rule is shown in the selected attempt.
            This is not a passing result.
          </p>
        )}
        {evidence.map((e) => (
          <div className="gr-evidence" key={e.id}>
            <p>
              <strong>
                {e.result} · {e.producer}
              </strong>{" "}
              — {e.summary}
            </p>
            {onArtifact && (
              <button type="button" onClick={() => onArtifact(e.artifact)}>
                Inspect evidence: {e.id}
              </button>
            )}
          </div>
        ))}
      </details>
      <section className="gr-curation" aria-label="Human curation">
        <h4>Human curation</h4>
        {saved ? (
          <div className="gr-saved">
            <p>
              <strong>Local draft · {saved.disposition}</strong> ·{" "}
              {saved.reviewer} (self-reported)
            </p>
            <p className="gr-prose">{saved.rationale}</p>
            <dl>
              <dt>Evidence or evidence needed</dt>
              <dd className="gr-prose">{saved.basis}</dd>
              <dt>Cost and accepted uncertainty</dt>
              <dd className="gr-prose">{saved.tradeoff}</dd>
              {saved.proposal && (
                <>
                  <dt>Proposed change</dt>
                  <dd className="gr-prose">{saved.proposal}</dd>
                </>
              )}
            </dl>
            <p className="gr-muted">
              Recorded {new Date(saved.recordedAt).toLocaleString()}. Sources
              are unverified. This draft does not establish why the original
              author selected the rule.
            </p>
            <button type="button" onClick={() => download(saved)}>
              Download saved review
            </button>
          </div>
        ) : (
          <p>No curation draft saved for this rule and policy version.</p>
        )}
        <details className="gr-form-disclosure">
          <summary>
            {saved ? "Edit curation draft" : "Record a curation draft"}
          </summary>
          <p>
            Record a recommendation for owner review. This saves locally; it
            does not approve a policy, alter a gate, or authorize another run.
            Save before switching rules.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <label htmlFor={`${formId}-disposition`}>Recommendation</label>
            <select
              id={`${formId}-disposition`}
              value={fields.disposition}
              onChange={(e) => edit("disposition", e.target.value)}
            >
              <option value="investigate">
                Investigate — evidence is insufficient
              </option>
              <option value="keep">Keep the current rule</option>
              <option value="change">Propose a change</option>
              <option value="remove">Propose removing the rule</option>
            </select>
            <label htmlFor={`${formId}-reviewer`}>
              Reviewer name (self-reported)
            </label>
            <input
              id={`${formId}-reviewer`}
              required
              maxLength={200}
              value={fields.reviewer}
              onChange={(e) => edit("reviewer", e.target.value)}
            />
            {(
              [
                [
                  "rationale",
                  "Why is this recommendation appropriate for this application?",
                  "Connect the rule to a concrete failure mode or requirement.",
                ],
                [
                  "basis",
                  "Supporting evidence or evidence still needed",
                  "Name the incident, requirement, code path, test, or source. If evidence is missing, say what you need.",
                ],
                [
                  "tradeoff",
                  "Cost and accepted uncertainty",
                  "What useful work could this rule block? What risk would remain if it changed?",
                ],
                [
                  "proposal",
                  "Proposed policy change",
                  "For a change recommendation, specify the new setting and how you would validate it.",
                ],
              ] as const
            ).map(([name, label, hint]) => (
              <div key={name}>
                <label htmlFor={`${formId}-${name}`}>{label}</label>
                <p className="gr-field-hint" id={`${formId}-${name}-hint`}>
                  {hint}
                </p>
                <textarea
                  id={`${formId}-${name}`}
                  aria-describedby={`${formId}-${name}-hint`}
                  required={
                    name !== "proposal" || fields.disposition === "change"
                  }
                  maxLength={6000}
                  rows={3}
                  value={fields[name]}
                  onChange={(e) => edit(name, e.target.value)}
                />
              </div>
            ))}
            <button type="submit">Save curation draft</button>
          </form>
        </details>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
      </section>
    </article>
  );
}
