import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  ChevronRight,
  Circle,
  CircleAlert,
  FileCode2,
  GitBranch,
  ListFilter,
  Search,
  Shield,
  X,
  RotateCcw,
  ExternalLink,
  ScrollText,
} from "lucide-react";
import { parseFactory } from "./core/factory";
import { RunSchema, type Factory, type Run } from "./core/schema";
import type { PilotReport } from "./pilot/report";
import { buildTransitions, type TransitionSnapshot } from "./pilot/transitions";
import { renderReadable } from "../public/readable.js";
import "../public/readable.css";
import "./run-workspace.css";
import { GuardrailReviewPanel } from "./guardrail-review";
import { explainEvaluation } from "./core/explanations";
import "./understanding.css";

type Bundle = {
  report: PilotReport;
  factory: Factory;
  inputs: Run[];
  transitions: TransitionSnapshot[];
  base: string;
};
type Tab = "checks" | "fence" | "events" | "actions";
type View = { run: string; attempt: number; tab: Tab; stage: string };
type Inspection = {
  title: string;
  subtitle: string;
  value: unknown;
  artifact?: string;
  error?: string;
};
const tabs: Tab[] = ["checks", "fence", "events", "actions"];
const labels = {
  checks: "Checks",
  fence: "Fence",
  events: "Events",
  actions: "Next actions",
};
const statusLabels: Record<string, string> = {
  pass: "Passed",
  fail: "Failed",
  blocked: "Blocked",
  waiting: "Not reached",
  conditional: "Conditional",
  denied: "Forbidden",
  unsupported: "Unsupported",
  "awaiting-owner": "Owner review",
  "fence-blocked": "Scope rejected",
  "verification-failed": "Verification failed",
};
function Status({ value, label }: { value: string; label?: string }) {
  const Icon =
    value === "pass"
      ? Check
      : ["blocked", "fail", "denied", "fence-blocked"].includes(value)
        ? CircleAlert
        : Circle;
  return (
    <span className={`run-status s-${value}`}>
      <Icon size={13} aria-hidden="true" />
      {label ?? statusLabels[value] ?? value}
    </span>
  );
}
function readView(): View {
  const q = new URLSearchParams(location.search);
  return {
    run: q.get("run") ?? "repair",
    attempt: Number(q.get("attempt")) || 1,
    tab: tabs.includes(q.get("tab") as Tab) ? (q.get("tab") as Tab) : "checks",
    stage: q.get("stage") ?? "all",
  };
}
async function response(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Cannot load recorded data (${r.status}).`);
  return r;
}
async function load(): Promise<Bundle> {
  const latest = await (
    await response(
      new URLSearchParams(location.search).get("source") === "agent"
        ? "/agent-latest.json"
        : "/pilot-latest.json",
    )
  ).json();
  if (!/^[a-zA-Z0-9-]+$/.test(latest.sessionId))
    throw new Error("Invalid session identifier.");
  const base = `/pilots/${latest.sessionId}/`;
  const [report, yaml] = await Promise.all([
    response(base + "report.json").then((r) =>
      r.json(),
    ) as Promise<PilotReport>,
    response(base + "factory.yaml").then((r) => r.text()),
  ]);
  const factory = parseFactory(yaml);
  const inputs = await Promise.all(
    report.runs.flatMap((r) =>
      r.evaluations.map((_, i) =>
        response(base + `runs/${r.id}/attempt-${i + 1}/run.json`)
          .then((r) => r.json())
          .then((v) => RunSchema.parse(v)),
      ),
    ),
  );
  if (!report.runs.length)
    throw new Error(
      report.execution?.reason ||
        "Session has no completed verification attempts.",
    );
  const transitions = await buildTransitions(factory, report, inputs);
  return { report, factory, inputs, transitions, base };
}
function Readable({ value }: { value: unknown }) {
  if (typeof value === "string")
    return (
      <pre
        className="run-artifact-text"
        tabIndex={0}
        role="region"
        aria-label="Artifact contents"
      >
        {value}
      </pre>
    );
  return (
    <div
      className="run-readable"
      dangerouslySetInnerHTML={{ __html: renderReadable(value) }}
    />
  );
}
function App() {
  const [bundle, setBundle] = useState<Bundle>();
  const [error, setError] = useState("");
  const [view, setView] = useState(readView);
  const [search, setSearch] = useState("");
  const [eventSearch, setEventSearch] = useState("");
  const [failedOnly, setFailedOnly] = useState(false);
  const [inspection, setInspection] = useState<Inspection>();
  const [notice, setNotice] = useState("");
  const inspectorTitle = useRef<HTMLHeadingElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const requestId = useRef(0);
  function start() {
    setError("");
    load()
      .then(setBundle)
      .catch((e) => setError(String(e.message)));
  }
  useEffect(start, []);
  useEffect(() => {
    const back = () => {
      requestId.current++;
      setView(readView());
      setInspection(undefined);
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  function navigate(change: Partial<View>) {
    const next = { ...view, ...change };
    setView(next);
    setInspection(undefined);
    setEventSearch("");
    setFailedOnly(false);
    requestId.current++;
    const q = new URLSearchParams({
      run: next.run,
      attempt: String(next.attempt),
      tab: next.tab,
    });
    if (new URLSearchParams(location.search).get("source") === "agent")
      q.set("source", "agent");
    if (next.stage !== "all") q.set("stage", next.stage);
    history.pushState(null, "", `${location.pathname}?${q}`);
  }
  function inspect(value: Inspection) {
    requestId.current++;
    if (!inspection) origin.current = document.activeElement as HTMLElement;
    setInspection(value);
  }
  function close() {
    requestId.current++;
    setInspection(undefined);
    document
      .querySelectorAll<HTMLElement>(".run-app [inert]")
      .forEach((element) => {
        element.inert = false;
      });
    origin.current?.isConnected && origin.current.focus();
  }
  useEffect(() => {
    if (inspection) inspectorTitle.current?.focus();
  }, [inspection]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && inspection) close();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [inspection]);
  useEffect(() => {
    if (!inspection) return;
    const mobile = window.matchMedia("(max-width: 700px)");
    const background = [
      ...document.querySelectorAll<HTMLElement>(
        ".run-topbar, .run-sidebar, .run-main, .run-statusbar",
      ),
    ];
    const sync = () =>
      background.forEach((element) => {
        element.inert = mobile.matches;
      });
    const trap = (event: KeyboardEvent) => {
      if (!mobile.matches || event.key !== "Tab") return;
      const items = [
        ...document.querySelectorAll<HTMLElement>(
          ".run-inspector button, .run-inspector a[href], .run-inspector summary, .run-inspector [tabindex='0']",
        ),
      ].filter((el) => el.getClientRects().length);
      const first = items[0],
        last = items.at(-1);
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === inspectorTitle.current)
      ) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    sync();
    mobile.addEventListener("change", sync);
    window.addEventListener("keydown", trap);
    return () => {
      background.forEach((element) => {
        element.inert = false;
      });
      mobile.removeEventListener("change", sync);
      window.removeEventListener("keydown", trap);
    };
  }, [inspection]);
  async function inspectArtifact(path: string) {
    if (!bundle?.report.artifacts.some((a) => a.path === path)) return;
    if (!inspection) origin.current = document.activeElement as HTMLElement;
    const id = ++requestId.current;
    setInspection({ title: "Loading evidence", subtitle: path, value: null });
    try {
      const artifact = await response(bundle.base + path);
      const value = path.endsWith(".json")
        ? await artifact.json()
        : await artifact.text();
      if (requestId.current === id)
        setInspection({
          title: "Recorded evidence",
          subtitle: path,
          value,
          artifact: path,
        });
    } catch (e) {
      if (requestId.current === id)
        setInspection({
          title: "Evidence unavailable",
          subtitle: path,
          value: null,
          error: String(e),
        });
    }
  }
  if (!bundle)
    return (
      <main className="run-loading">
        <img src="/favicon.svg" width="32" alt="" />
        <h1>Factory Workbench</h1>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button onClick={start}>Retry loading session</button>
          </>
        ) : (
          <p role="status">Loading session and replaying recorded decisions…</p>
        )}
        <a href="/pilot-report.html">Open retained report</a>
      </main>
    );
  const { report, factory, inputs, transitions, base } = bundle;
  const run = report.runs.find((r) => r.id === view.run) ?? report.runs[0];
  const attempt = Math.min(Math.max(view.attempt, 1), run.attempts);
  const evaluation = run.evaluations[attempt - 1];
  const input = inputs.find((i) => i.id === evaluation.runId)!;
  const snapshot = transitions.find(
    (t) => t.runId === run.id && t.attempt === attempt,
  )!;
  const checks = run.checks.filter((c) => c.attempt === attempt);
  const events = report.events.filter(
    (e) => e.runId === run.id && e.attempt === attempt,
  );
  const stage = evaluation.stages.find((s) => s.id === view.stage);
  const stoppedAtFence = evaluation.fence.some((f) => f.status === "blocked");
  const owner = !stoppedAtFence && evaluation.nextStage === "handoff";
  const explanation = explainEvaluation(evaluation);
  const testRows = checks.flatMap((c) =>
    c.tests
      ? c.tests.map((t) => ({
          ...t,
          artifact: c.artifact,
          duration: c.durationMs,
          stage: "verify",
        }))
      : [
          {
            name: "Source syntax · node --check",
            kind: "static",
            passed: c.exitCode === 0,
            examples: 1,
            error: undefined,
            artifact: c.artifact,
            duration: c.durationMs,
            stage: "implement",
          },
        ],
  );
  const visibleTests = [...testRows]
    .sort((a, b) => Number(a.passed) - Number(b.passed))
    .filter(
      (t) => (!failedOnly || !t.passed) && (!stage || stage.id === t.stage),
    );
  const visibleEvents = events.filter(
    (e) =>
      (!stage || e.stage === stage.id) &&
      `${e.type} ${e.summary} ${JSON.stringify(e.details)}`
        .toLowerCase()
        .includes(eventSearch.toLowerCase()),
  );
  const shownRuns = report.runs.filter((r) =>
    `${r.name} ${r.id} ${r.outcome}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const counts = {
    checks: testRows.length,
    fence: evaluation.fence.length,
    events: events.length,
    actions: snapshot.actions.length,
  };
  const previous =
    attempt > 1
      ? run.checks
          .filter((c) => c.attempt === attempt - 1)
          .flatMap((c) => c.tests ?? [])
      : [];
  const contextValue = {
    repository: input.repository,
    revision: input.revision,
    changedFiles: input.changedFiles,
    author: input.author,
    attempt: input.attempt,
  };
  return (
    <div className="run-app">
      <header className="run-topbar">
        <a href="/" className="run-brand" aria-label="Factory Workbench home">
          <img src="/favicon.svg" width="25" height="25" alt="" />
          <span>Factory Workbench</span>
        </a>
        <span className="run-divider">/</span>
        <span className="run-repo">
          <GitBranch size={15} aria-hidden="true" />
          {report.repository}
        </span>
        <span className="run-session">
          Recorded session ·{" "}
          {new Date(report.startedAt).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          })}{" "}
          UTC
        </span>
        <a className="run-report-link" href={base + "index.html"}>
          <ScrollText size={15} aria-hidden="true" />
          <span>Full report</span>
        </a>
      </header>
      <aside className="run-sidebar" aria-label="Run list">
        <div className="run-sidebar-title">
          <h1>Runs</h1>
          <span>{report.runs.length}</span>
        </div>
        <label className="run-search">
          <Search size={15} aria-hidden="true" />
          <input
            aria-label="Find a run"
            placeholder="Find a run…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="run-source-switch">
          <a
            href="/pilot.html"
            aria-current={!report.execution ? "page" : undefined}
          >
            Scripted pilot
          </a>
          <a
            href="/pilot.html?source=agent"
            aria-current={report.execution ? "page" : undefined}
          >
            Coding CLI
          </a>
        </div>
        <div className="run-list-label">
          {report.execution
            ? `${report.execution.provider.toUpperCase()} / RECORDED EXECUTION`
            : "PUBLIC REPOSITORY PILOT"}
        </div>
        <nav aria-label="Recorded runs">
          {shownRuns.map((r) => (
            <button
              key={r.id}
              className={`run-item ${run.id === r.id ? "selected" : ""}`}
              aria-current={run.id === r.id ? "true" : undefined}
              onClick={() =>
                navigate({ run: r.id, attempt: r.attempts, stage: "all" })
              }
            >
              <span className="run-item-name">
                {r.name}
                <ChevronRight size={14} aria-hidden="true" />
              </span>
              <Status
                value={r.outcome}
                label={`Latest: ${statusLabels[r.outcome]}`}
              />
              <span className="run-item-meta">
                {r.id} · {r.attempts}{" "}
                {r.attempts === 1 ? "attempt" : "attempts"}
              </span>
            </button>
          ))}
        </nav>
        {!shownRuns.length && (
          <p className="run-empty">No runs match “{search}”.</p>
        )}
        <div className="run-sidebar-bottom">
          <Shield size={16} aria-hidden="true" />
          <div>
            <strong>Recorded local execution</strong>
            <p>
              {report.execution
                ? "Actual coding CLI. Review only."
                : "Controlled exercises. Review only."}
            </p>
            <a href="/">
              Discovery & factory design{" "}
              <ArrowRight size={12} aria-hidden="true" />
            </a>
          </div>
        </div>
      </aside>
      <main className="run-main" id="run-main">
        <div className="run-heading">
          <div className="run-heading-meta">
            <span>{run.id}</span>
            <span> / </span>
            <span>
              Attempt {attempt} of {run.attempts}
            </span>
            <code title={report.commit}>{report.commit.slice(0, 10)}</code>
          </div>
          <div className="run-title-line">
            <h1>{run.name}</h1>
            <Status
              value={
                stoppedAtFence
                  ? "fence-blocked"
                  : owner
                    ? "awaiting-owner"
                    : "blocked"
              }
              label={snapshot.state}
            />
          </div>
          <p>{run.exercise}</p>
          {report.execution && report.execution.status !== "awaiting-owner" && (
            <p role="status" className="run-session-stop">
              Controller {report.execution.status} after{" "}
              {report.execution.invocations ?? run.attempts} CLI invocations.
              The last completed gate evaluation is shown below.{" "}
              {report.execution.reason}
            </p>
          )}
        </div>
        <section className="u-run-summary" aria-label="Attempt interpretation">
          <h2>{explanation.title}</h2>
          <p>{explanation.reason}</p>
          <dl className="u-facts">
            <div>
              <dt>Change under review</dt>
              <dd>
                {input.changedFiles.length
                  ? input.changedFiles.join(", ")
                  : "No changed files declared"}
                . This is the selected attempt's declared scope; inspect the
                retained diff to verify actual changes.
              </dd>
            </div>
            <div>
              <dt>Verification observed</dt>
              <dd>
                {testRows.length
                  ? `${testRows.filter((test) => test.passed).length} of ${testRows.length} displayed check groups passed. ${testRows.filter((test) => !test.passed).length} failed. These counts do not represent the upstream full suite.`
                  : "No command check results were recorded for this attempt."}
              </dd>
            </div>
            <div>
              <dt>Next human decision</dt>
              <dd>{explanation.next}</dd>
            </div>
          </dl>
          <button
            onClick={() => navigate({ tab: explanation.target, stage: "all" })}
          >
            {explanation.target === "fence"
              ? "Review blocking rules"
              : explanation.target === "checks"
                ? "Review verification evidence"
                : "Review handoff conditions"}
          </button>
          <button
            className="u-inspect-gate"
            onClick={() =>
              inspect({
                title: "Gate decision",
                subtitle: `Attempt ${attempt} at ${snapshot.at}`,
                value: evaluation,
              })
            }
          >
            Inspect gate
          </button>
          {run.evaluations.length > 1 && (
            <details>
              <summary>What changed across attempts</summary>
              <ol>
                {run.evaluations.map((item, index) => {
                  const interpretation = explainEvaluation(item);
                  return (
                    <li key={item.runId}>
                      <button
                        onClick={() =>
                          navigate({ attempt: index + 1, stage: "all" })
                        }
                      >
                        Inspect attempt {index + 1}
                      </button>
                      <p>
                        <strong>{interpretation.title}.</strong>{" "}
                        {interpretation.reason}
                      </p>
                    </li>
                  );
                })}
              </ol>
              <p>
                Each description refers to its own recorded evaluation. A later
                result does not replace an earlier failure.
              </p>
            </details>
          )}
        </section>
        <section className="run-route" aria-label="Attempt history">
          <div className="run-section-bar">
            <h2>Execution</h2>
            <span>Recorded gate states · select to inspect</span>
          </div>
          {run.evaluations.map((ev, i) => (
            <div
              key={i}
              className={`run-route-row ${attempt === i + 1 ? "active" : ""}`}
            >
              <button
                className="run-attempt"
                aria-pressed={attempt === i + 1}
                onClick={() =>
                  navigate({ run: run.id, attempt: i + 1, stage: "all" })
                }
              >
                <span>Attempt {i + 1}</span>
                {i > 0 && (
                  <small>
                    <RotateCcw size={11} aria-hidden="true" />
                    Retry
                  </small>
                )}
              </button>
              <div className="run-stages">
                {ev.stages.map((s) => (
                  <button
                    key={s.id}
                    className={`run-stage s-${s.status} ${attempt === i + 1 && view.stage === s.id ? "chosen" : ""}`}
                    aria-label={`Attempt ${i + 1}: ${s.name}, ${statusLabels[s.status]}`}
                    aria-pressed={attempt === i + 1 && view.stage === s.id}
                    onClick={() =>
                      navigate({ run: run.id, attempt: i + 1, stage: s.id })
                    }
                  >
                    <span className="run-stage-dot">
                      {s.status === "pass" ? (
                        <Check size={12} />
                      ) : s.status === "blocked" ? (
                        <span>!</span>
                      ) : (
                        <span />
                      )}
                    </span>
                    <span>{s.name}</span>
                    <small>{statusLabels[s.status]}</small>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
        <nav className="run-tabs" aria-label="Run views">
          {tabs.map((tab) => (
            <button
              key={tab}
              aria-current={view.tab === tab ? "page" : undefined}
              onClick={() => navigate({ tab })}
            >
              {labels[tab]}
              <span>{counts[tab]}</span>
            </button>
          ))}
        </nav>
        <section className="run-content" aria-label={labels[view.tab]}>
          {stage && (
            <div className="run-stage-filter">
              <span>
                Stage: <strong>{stage.name}</strong>
              </span>
              <button onClick={() => navigate({ stage: "all" })}>
                <X size={13} />
                Clear stage filter
              </button>
            </div>
          )}
          {view.tab === "checks" && (
            <>
              <div className="run-section-bar">
                <h2>{stage ? stage.name : "Verification results"}</h2>
                <label className="run-toggle">
                  <input
                    type="checkbox"
                    checked={failedOnly}
                    onChange={(e) => setFailedOnly(e.target.checked)}
                  />
                  Failures only
                </label>
              </div>
              {stage && (
                <div className="run-stage-requirements">
                  {stage.checks.map((c) => (
                    <button
                      key={c.id}
                      onClick={() =>
                        inspect({
                          title: `${stage.name}: ${c.id}`,
                          subtitle: "Recorded gate requirement",
                          value: c,
                          artifact: input.evidence.find((e) =>
                            c.evidenceIds.includes(e.id),
                          )?.artifact,
                        })
                      }
                    >
                      <Status value={c.status} />
                      <strong>{c.id}</strong>
                      <span>{c.reason}</span>
                      <ChevronRight size={14} />
                    </button>
                  ))}
                </div>
              )}
              {visibleTests.length ? (
                <div className="run-table-scroll">
                  <table className="run-table">
                    <thead>
                      <tr>
                        <th>Check</th>
                        <th>Kind</th>
                        <th>Result</th>
                        {attempt > 1 && <th>Previous attempt</th>}
                        <th>
                          <span className="sr-only">Inspect</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleTests.map((t) => (
                        <tr
                          key={t.name}
                          className={
                            inspection?.title === t.name
                              ? "inspected-row"
                              : undefined
                          }
                        >
                          <th scope="row">
                            <button
                              onClick={() =>
                                inspect({
                                  title: t.name,
                                  subtitle: `${t.kind} · attempt ${attempt}`,
                                  artifact: t.artifact,
                                  value: {
                                    result: t.passed ? "pass" : "fail",
                                    plannedExamples: t.examples,
                                    ...(t.error ? { assertion: t.error } : {}),
                                    commandDurationMs: t.duration,
                                  },
                                })
                              }
                            >
                              {t.name}
                            </button>
                          </th>
                          <td>{t.kind}</td>
                          <td>
                            <Status value={t.passed ? "pass" : "fail"} />
                          </td>
                          {attempt > 1 && (
                            <td>
                              {previous.find((p) => p.name === t.name) ? (
                                <Status
                                  value={
                                    previous.find((p) => p.name === t.name)!
                                      .passed
                                      ? "pass"
                                      : "fail"
                                  }
                                />
                              ) : (
                                "—"
                              )}
                            </td>
                          )}
                          <td>
                            <button
                              className="run-icon-button"
                              aria-label={`Open command for ${t.name}`}
                              onClick={() => inspectArtifact(t.artifact)}
                            >
                              <FileCode2 size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="run-empty">
                  <ListFilter size={22} />
                  <h3>
                    {failedOnly
                      ? "No failed checks in this selection"
                      : "No command checks at this stage"}
                  </h3>
                  <p>
                    {stoppedAtFence
                      ? "The fence stopped this attempt before verification."
                      : "Select another stage or clear the filter to inspect executed checks."}
                  </p>
                </div>
              )}
              <p className="run-footnote">
                Controller-owned acceptance checks. The upstream full suite was
                not run. Counts describe check groups, not individual property
                examples.
              </p>
            </>
          )}
          {view.tab === "fence" && (
            <>
              <GuardrailReviewPanel
                factory={factory}
                evaluation={evaluation}
                run={input}
                onArtifact={(path) => void inspectArtifact(path)}
              />
              <div className="run-section-bar">
                <h2>Scope decisions</h2>
                <button
                  onClick={() =>
                    inspect({
                      title: "Configured fence",
                      subtitle: factory.name,
                      value: factory.fence,
                    })
                  }
                >
                  <Shield size={14} />
                  View policy
                </button>
              </div>
              <div className="run-table-scroll">
                <table className="run-table">
                  <thead>
                    <tr>
                      <th>Rule</th>
                      <th>Decision</th>
                      <th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {evaluation.fence.map((rule) => (
                      <tr key={rule.id}>
                        <th scope="row">
                          <button
                            onClick={() =>
                              inspect({
                                title: rule.id,
                                subtitle: "Fence decision",
                                value: rule,
                              })
                            }
                          >
                            {rule.id.replaceAll("-", " ")}
                          </button>
                        </th>
                        <td>
                          <Status value={rule.status} />
                        </td>
                        <td>{rule.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="run-boundary">
                <div>
                  <h3>Allowed paths</h3>
                  {factory.fence.allowedPathPrefixes.map((p) => (
                    <code key={p}>{p}</code>
                  ))}
                </div>
                <div>
                  <h3>Denied paths</h3>
                  {factory.fence.deniedPathPrefixes.map((p) => (
                    <code key={p}>{p}</code>
                  ))}
                </div>
                <div>
                  <h3>Budget</h3>
                  <p>
                    {factory.fence.maxAttempts} attempts ·{" "}
                    {factory.fence.maxFiles} files
                  </p>
                </div>
              </div>
              <p className="run-footnote">
                The pilot guard enforces its own declared writes. The evaluator
                is not an OS sandbox and does not authenticate identities.
              </p>
            </>
          )}
          {view.tab === "events" && (
            <>
              <p className="run-footnote">
                Read the recorded action first, then use its loop and stage to
                locate it in the process. Open an event for inputs, outputs, and
                linked artifacts. The event identifier and timestamp preserve
                the recorded order.
              </p>
              <div className="run-section-bar">
                <h2>
                  Attempt event log{" "}
                  <span className="run-muted">
                    {visibleEvents.length} / {events.length}
                  </span>
                </h2>
                <label className="run-search">
                  <Search size={14} />
                  <input
                    aria-label="Search attempt events"
                    placeholder="Find event, path, or result…"
                    value={eventSearch}
                    onChange={(e) => setEventSearch(e.target.value)}
                  />
                </label>
              </div>
              <div className="run-table-scroll">
                <table className="run-table run-event-table">
                  <thead>
                    <tr>
                      <th>Event / UTC</th>
                      <th>Loop / stage</th>
                      <th>What happened</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEvents.map((e) => (
                      <tr key={e.sequence}>
                        <th scope="row">
                          <button
                            onClick={() =>
                              inspect({
                                title: `Event #${e.sequence}`,
                                subtitle: e.summary,
                                value: {
                                  recordedAt: e.timestamp,
                                  run: e.runId,
                                  attempt: e.attempt,
                                  loop: e.loop,
                                  stage: e.stage,
                                  type: e.type,
                                  details: e.details,
                                  previousHash: e.previousHash,
                                  hash: e.hash,
                                },
                                artifact:
                                  typeof e.details.artifact === "string"
                                    ? e.details.artifact
                                    : undefined,
                              })
                            }
                          >
                            #{e.sequence}
                            <small>{e.timestamp.slice(11, 23)}</small>
                          </button>
                        </th>
                        <td>
                          {e.loop}
                          <small>{e.stage}</small>
                        </td>
                        <td>
                          <strong>{e.summary}</strong>
                          <span>{e.type}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!visibleEvents.length && (
                <p className="run-empty">No events match this selection.</p>
              )}
              <p className="run-footnote">
                Instrumented controller events. Collection and gardener events
                are in the{" "}
                <a href={base + "index.html#events"}>complete session ledger</a>
                .
              </p>
            </>
          )}
          {view.tab === "actions" && (
            <>
              <div className="u-decision">
                <h2>Decision required</h2>
                <p>{explanation.next}</p>
                <p className="run-footnote">
                  The options below are policy evaluations at the recorded time.
                  Open an option to inspect its conditions; these controls do
                  not execute it.
                </p>
              </div>
              <div className="run-section-bar">
                <h2>Policy evaluation from this attempt</h2>
                <span>Hypothetical · no execution</span>
              </div>
              <div className="run-action-list">
                {snapshot.actions.map((action) => (
                  <button
                    key={action.id}
                    onClick={() =>
                      inspect({
                        title: action.action,
                        subtitle:
                          "Hypothetical action · evaluated at the recorded time",
                        value: action,
                      })
                    }
                  >
                    <div>
                      <Status value={action.status} />
                      <strong>{action.action}</strong>
                      <p>{action.reason}</p>
                    </div>
                    <ChevronRight size={17} />
                  </button>
                ))}
              </div>
              <p className="run-footnote">
                Conditional means scope is eligible; fresh evidence and host
                authority are still required. Selecting an action inspects its
                evaluation.
              </p>
            </>
          )}
        </section>
      </main>
      <aside
        className={`run-inspector ${inspection ? "has-selection" : ""}`}
        aria-label={inspection ? "Evidence inspector" : "Attempt context"}
      >
        <div className="run-inspector-top">
          <h2 ref={inspectorTitle} tabIndex={-1}>
            {inspection ? "Inspector" : "Attempt context"}
          </h2>
          {inspection && (
            <button
              className="run-icon-button"
              aria-label="Close inspector"
              onClick={close}
            >
              <X size={17} />
            </button>
          )}
        </div>
        {inspection ? (
          <div className="run-inspector-body">
            <span className="run-kicker">
              RECORDED SESSION / {run.id.toUpperCase()}
            </span>
            <h3>{inspection.title}</h3>
            <p className="run-muted">{inspection.subtitle}</p>
            {inspection.error ? (
              <p role="alert">{inspection.error}</p>
            ) : (
              <Readable value={inspection.value} />
            )}
            {inspection.artifact &&
              report.artifacts.some((a) => a.path === inspection.artifact) && (
                <div className="run-artifact-actions">
                  <button onClick={() => inspectArtifact(inspection.artifact!)}>
                    <FileCode2 size={14} />
                    Inspect command / artifact
                  </button>
                  <a href={base + inspection.artifact} download>
                    <ArrowDownToLine size={14} />
                    Download original
                  </a>
                  <code>{inspection.artifact}</code>
                </div>
              )}
            <details className="raw-data">
              <summary>Developer data · raw JSON</summary>
              <pre>{JSON.stringify(inspection.value, null, 2)}</pre>
            </details>
          </div>
        ) : (
          <div className="run-inspector-body">
            <span className="run-kicker">ATTEMPT {attempt}</span>
            <h3>{snapshot.state}</h3>
            <dl className="run-context">
              <dt>Repository</dt>
              <dd>{report.repository}</dd>
              <dt>Source commit</dt>
              <dd>
                <a href={report.sourceUrl} target="_blank" rel="noreferrer">
                  <code>{report.commit.slice(0, 12)}</code>
                  <ExternalLink size={11} />
                </a>
              </dd>
              <dt>Evaluated</dt>
              <dd>{snapshot.at.replace("T", " ").replace("Z", " UTC")}</dd>
              <dt>Evidence</dt>
              <dd>{input.evidence.length} supplied items</dd>
              <dt>Policy</dt>
              <dd>
                <button
                  onClick={() =>
                    inspect({
                      title: factory.name,
                      subtitle: "Recorded factory definition",
                      value: factory,
                    })
                  }
                >
                  {factory.name}
                </button>
              </dd>
            </dl>
            {report.execution && (
              <div className="run-agent-evidence">
                <h4>Execution evidence</h4>
                {[
                  ["Baseline verification", "baseline.json"],
                  [
                    "Codex proposal",
                    `runs/${run.id}/attempt-${attempt}/proposal.json`,
                  ],
                  [
                    "Change diff",
                    `runs/${run.id}/attempt-${attempt}/change.patch`,
                  ],
                  ["CLI transcript", `harness/attempt-${attempt}/command.json`],
                  ["Container isolation", "isolation.json"],
                ]
                  .filter(([, path]) =>
                    report.artifacts.some((a) => a.path === path),
                  )
                  .map(([label, path]) => (
                    <button key={path} onClick={() => inspectArtifact(path)}>
                      {label}
                      <ChevronRight size={12} />
                    </button>
                  ))}
              </div>
            )}
            <h4>Proposed files</h4>
            <ul className="run-file-list">
              {input.changedFiles.map((p) => (
                <li key={p}>
                  <FileCode2 size={14} />
                  <code>{p}</code>
                </li>
              ))}
            </ul>
            <button
              className="run-context-link"
              onClick={() =>
                inspect({
                  title: "Run input",
                  subtitle: `Attempt ${attempt}`,
                  value: contextValue,
                })
              }
            >
              Inspect revision and inputs <ArrowRight size={14} />
            </button>
            <div className="run-context-note">
              <Shield size={16} />
              <p>
                {owner
                  ? "Technical gates passed. Human evidence is still missing; this change has not been approved or released."
                  : "Select a check, gate, or event to inspect its recorded evidence without leaving this attempt."}
              </p>
            </div>
          </div>
        )}
      </aside>
      <footer className="run-statusbar">
        <span>
          <span className="run-local-dot" />
          Local · review workspace
        </span>
        <span>{report.events.length} session events · decisions replayed</span>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(location.href);
              setNotice("View link copied");
            } catch {
              setNotice(
                "Copy unavailable; copy the address from your browser.",
              );
            }
          }}
        >
          Copy view link
        </button>
        <span role="status">{notice}</span>
      </footer>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
