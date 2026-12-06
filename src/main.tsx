import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  BookOpen,
  Boxes,
  Check,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  FileJson,
  GitBranch,
  Layers,
  Leaf,
  Play,
  Search,
  Upload,
  X,
} from "lucide-react";
import { demoCorpus, demoRun, demoTime } from "./core/demo";
import { discover, assess, garden, type Candidate } from "./core/discovery";
import {
  draftFactory,
  evaluate,
  factoryYaml,
  parseFactory,
  type Evaluation,
} from "./core/factory";
import { importCorpus } from "./core/imports";
import { exportBundle } from "./core/export";
import { RunSchema, type Corpus, type Observation } from "./core/schema";
import "./style.css";
import { GuardrailReviewPanel } from "./guardrail-review";
import {
  CandidateUnderstanding,
  FactoryUnderstanding,
  EvidenceUnderstanding,
  ProposalUnderstanding,
} from "./understanding";

type Tab = "discover" | "factory" | "evidence" | "gardener" | "learn";
const nav = [
  { id: "discover", name: "Process discovery", icon: Search },
  { id: "factory", name: "Factory configuration", icon: GitBranch },
  { id: "evidence", name: "Evidence library", icon: Layers },
  { id: "gardener", name: "Policy proposals", icon: Leaf },
  { id: "learn", name: "Reference", icon: BookOpen },
] as const;
function download(name: string, value: unknown) {
  const blob = new Blob(
    [typeof value === "string" ? value : JSON.stringify(value, null, 2)],
    { type: typeof value === "string" ? "text/plain" : "application/json" },
  );
  const url = URL.createObjectURL(blob),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function initialCorpus() {
  try {
    const saved = localStorage.getItem("factory-corpus-v1");
    if (saved) return importCorpus(saved);
  } catch {
    /* Invalid or unavailable browser storage falls back to the labeled example. */
  }
  return demoCorpus;
}
function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
function App() {
  const [corpus, setCorpus] = useState<Corpus>(initialCorpus),
    [tab, setTab] = useState<Tab>("discover");
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);
  const candidates = discover(corpus),
    assessments = assess(corpus),
    proposals = garden(corpus);
  const [selectedId, setSelectedId] = useState("api-change");
  const selected = candidates.find((c) => c.id === selectedId) ?? candidates[0];
  const [yaml, setYaml] = useState(() => {
    const first = discover(corpus)[0];
    return first ? factoryYaml(draftFactory(first)) : "";
  });
  const [validation, setValidation] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null),
    [runMode, setRunMode] = useState(""),
    [busy, setBusy] = useState(false);
  const [query, setQuery] = useState(""),
    [source, setSource] = useState("all"),
    [record, setRecord] = useState<Observation | null>(null);
  const [showAssessment, setShowAssessment] = useState(false);
  const [yamlOpen, setYamlOpen] = useState(false);
  let factory;
  try {
    factory = parseFactory(yaml);
  } catch {
    factory = null;
  }
  const filtered = corpus.records.filter(
    (r) =>
      (source === "all" || r.source === source) &&
      `${r.title} ${r.repository} ${r.team} ${r.id} ${r.workItem} ${r.intent.replaceAll("-", " ")}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const observations = new Set(corpus.records.map((r) => r.repository)).size;
  function build(c: Candidate) {
    setSelectedId(c.id);
    setYaml(factoryYaml(draftFactory(c)));
    setEvaluation(null);
    setValidation("");
    setTab("factory");
  }
  async function load(file: File | undefined, type: "corpus" | "run") {
    if (!file) return;
    setError("");
    setNotice("");
    try {
      if (file.size > 10_000_000)
        throw new Error("File exceeds 10 MB. Import a smaller scoped export.");
      const raw = await file.text();
      if (type === "corpus") {
        const data = importCorpus(raw);
        setCorpus(data);
        setEvaluation(null);
        setRecord(null);
        setQuery("");
        setSource("all");
        setTab("discover");
        const first = discover(data)[0];
        if (first) {
          setSelectedId(first.id);
          setYaml(factoryYaml(draftFactory(first)));
        } else {
          setYaml("");
        }
        try {
          localStorage.setItem("factory-corpus-v1", JSON.stringify(data));
          setNotice("Observations imported and saved in this browser.");
        } catch {
          setNotice(
            "Imported for this session. Browser storage is unavailable; export to keep your work.",
          );
        }
      } else {
        const result = await evaluate(
          parseFactory(yaml),
          RunSchema.parse(JSON.parse(raw)),
          new Date().toISOString(),
        );
        setEvaluation(result);
        setRunMode("Imported evidence · evaluated now");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  async function simulate(
    scenario: "missing" | "passing" | "stale" | "outside",
  ) {
    setBusy(true);
    setError("");
    try {
      const f = { ...parseFactory(yaml), status: "qualified" as const };
      setEvaluation(await evaluate(f, await demoRun(f, scenario), demoTime));
      setRunMode("Simulation · temporary qualified copy · synthetic evidence");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function bundle() {
    try {
      download(
        "factory-bundle.json",
        await exportBundle(corpus, parseFactory(yaml)),
      );
      setNotice(
        "Bundle exported with factory, observations, assessment, map, and harness skill.",
      );
    } catch (e) {
      setError(String(e));
    }
  }
  function showEvidence(id: string) {
    const item = corpus.records.find((r) => r.id === id);
    if (item) {
      setRecord(item);
      setTab("evidence");
    }
  }
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setTab("discover");
          }}
        >
          <span className="brand-icon">
            <Boxes size={25} />
          </span>
          <span>
            factory<span className="brand-sub">WORKBENCH</span>
          </span>
        </a>
        <div className="workspace">
          <span className="workspace-dot" />
          <div>
            Local workspace
            <small>
              {corpus.mode === "demo"
                ? "Synthetic example data"
                : "Imported observations"}
            </small>
          </div>
        </div>
        <span className="nav-label">WORKSPACE</span>
        <nav aria-label="Main navigation">
          {nav.map((n) => (
            <button
              key={n.id}
              className={tab === n.id ? "nav-item active" : "nav-item"}
              onClick={() => {
                setTab(n.id);
                setError("");
                setNotice("");
              }}
              aria-current={tab === n.id ? "page" : undefined}
            >
              <n.icon size={18} />
              {n.name}
              {n.id === "gardener" && (
                <span className="nav-count">{proposals.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="sidebar-help" onClick={() => setTab("learn")}>
            <CircleHelp size={16} />
            Usage and definitions
            <ArrowRight size={15} />
          </button>
          <span className="version">
            Local workspace <span>v0.1</span>
          </span>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <ChevronRight size={13} />
            <strong>{nav.find((n) => n.id === tab)?.name}</strong>
          </div>
          <div className="top-actions">
            <span className="local-status">
              <i />
              No live connections
            </span>
            <label className="button secondary small">
              <Upload size={15} />
              Import observations
              <input
                type="file"
                accept=".json"
                aria-label="Import observations"
                onChange={(e) => {
                  void load(e.target.files?.[0], "corpus");
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </header>
        <main id="main">
          {corpus.mode === "demo" && (
            <div className="demo-banner">
              <span>
                <span className="demo-dot" />
                SYNTHETIC DATA
              </span>
              <p>
                Example observations only. Import team records to analyze actual
                work.
              </p>
              <button
                onClick={() =>
                  download("observations-example.json", demoCorpus)
                }
              >
                Download example data <ArrowDownToLine size={14} />
              </button>
            </div>
          )}
          {error && (
            <div className="alert error" role="alert">
              <strong>Couldn’t complete that action.</strong>
              <pre>{error}</pre>
              <button onClick={() => setError("")} aria-label="Dismiss error">
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div className="alert" role="status">
              {notice}
            </div>
          )}
          {tab === "discover" && (
            <>
              <div className="page-heading">
                <div>
                  <h1>Process discovery</h1>
                  <p className="subtitle">
                    Review recurring work, inferred handoffs, and gaps in
                    repository coverage.
                  </p>
                </div>
                <button
                  className="button secondary"
                  onClick={() => setShowAssessment(!showAssessment)}
                >
                  <ClipboardList size={16} />
                  {showAssessment
                    ? "Hide repository coverage"
                    : "Show repository coverage"}
                </button>
              </div>
              <div className="scope-strip">
                <div>
                  <span className="scope-icon">
                    <Boxes size={19} />
                  </span>
                  <div>
                    <strong>{corpus.name}</strong>
                    <small>Collection scope</small>
                  </div>
                </div>
                <div>
                  <strong>
                    {observations}
                    <span> / {corpus.expectedRepositories}</span>
                  </strong>
                  <small>repositories observed</small>
                </div>
                <div>
                  <strong>{corpus.records.length}</strong>
                  <small>source observations</small>
                </div>
                <div>
                  <strong>{candidates.length}</strong>
                  <small>candidate processes</small>
                </div>
                <div className="scope-note">
                  {Math.max(0, corpus.expectedRepositories - observations)}{" "}
                  repositories not yet observed
                  <br />
                  Coverage is not a readiness score.
                </div>
              </div>
              {showAssessment && (
                <section className="panel assessment">
                  <div className="section-title">
                    <h2>Repository coverage</h2>
                    <Badge>Observation coverage</Badge>
                  </div>
                  <p className="muted">
                    A recorded check or decision is evidence to investigate. It
                    does not establish that the application is ready for
                    autonomy.
                  </p>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Repository</th>
                          {assessments[0]?.dimensions.map((d) => (
                            <th key={d.id}>{d.name}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {assessments.map((a) => (
                          <tr key={a.repository}>
                            <th>{a.repository}</th>
                            {a.dimensions.map((d) => (
                              <td key={d.id}>
                                {d.status === "observed" ? (
                                  <button
                                    className="text-button"
                                    onClick={() =>
                                      showEvidence(d.evidenceRefs[0])
                                    }
                                  >
                                    Observed ↗
                                  </button>
                                ) : (
                                  <span className="unknown">Unknown</span>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
              <div className="discovery-layout">
                <section className="candidate-list">
                  <div className="section-title">
                    <h2>Candidate processes</h2>
                    <span className="muted">
                      {candidates.length} candidates
                    </span>
                  </div>
                  <p className="section-description">
                    Grouped by declared engineering intent.
                  </p>
                  {candidates.length === 0 && (
                    <div className="panel empty">
                      <Search />
                      <h3>No classified work yet</h3>
                      <p>
                        Inventory establishes what exists. Add work observations
                        with an intent and a stable work-item ID to identify
                        repeated processes.
                      </p>
                    </div>
                  )}
                  {candidates.map((c) => (
                    <button
                      key={c.id}
                      className={`candidate ${selected?.id === c.id ? "selected" : ""}`}
                      onClick={() => setSelectedId(c.id)}
                    >
                      <span className="candidate-top">
                        <span className="candidate-symbol">
                          <GitBranch size={18} />
                        </span>
                        <Badge
                          tone={c.status === "contested" ? "amber" : "neutral"}
                        >
                          {c.status === "contested"
                            ? "Conflicting evidence"
                            : "Candidate"}
                        </Badge>
                      </span>
                      <strong>{c.name}</strong>
                      <span className="candidate-meta">
                        {c.occurrences} work items <span>·</span>{" "}
                        {c.repositories.length} repositories
                      </span>
                      <span className="candidate-bottom">
                        {c.contradictions.length} conflicts · {c.gaps.length}{" "}
                        review flags
                        <ChevronRight size={16} />
                      </span>
                    </button>
                  ))}
                </section>
                {selected && (
                  <section className="panel loop-panel">
                    <div className="section-title">
                      <div>
                        <p className="eyebrow">SELECTED PROCESS</p>
                        <h2>{selected.name}</h2>
                      </div>
                      <Badge tone="teal">
                        {selected.evidenceRefs.length} observations
                      </Badge>
                    </div>
                    <p className="muted">
                      Inferred from {selected.occurrences} distinct work items.
                      Process ownership and exceptions require team review.
                    </p>
                    <CandidateUnderstanding
                      corpus={corpus}
                      candidate={selected}
                      onEvidence={showEvidence}
                    />
                    <div className="panel-footer">
                      <button
                        className="text-button"
                        onClick={() => {
                          setQuery(selected.intent.replaceAll("-", " "));
                          setSource("all");
                          setTab("evidence");
                        }}
                      >
                        View source evidence <ArrowRight size={15} />
                      </button>
                      <button
                        className="button primary"
                        onClick={() => build(selected)}
                      >
                        Create factory draft <ArrowRight size={16} />
                      </button>
                    </div>
                  </section>
                )}
              </div>
            </>
          )}
          {tab === "factory" && (
            <>
              <div className="page-heading">
                <div>
                  <h1>Factory configuration</h1>
                  <p className="subtitle">
                    Review responsibilities, required evidence, and stop
                    conditions before changing the configuration.
                  </p>
                </div>
                <button
                  className="button primary"
                  onClick={() => void bundle()}
                >
                  <ArrowDownToLine size={16} />
                  Export factory bundle
                </button>
              </div>
              {factory ? (
                <FactoryUnderstanding factory={factory} />
              ) : (
                <p role="alert">
                  No valid factory configuration is available. Open the YAML
                  editor to correct it.
                </p>
              )}
              <details
                className="panel editor-panel u-yaml-editor"
                open={yamlOpen || !factory}
                onToggle={(event) => setYamlOpen(event.currentTarget.open)}
              >
                <summary>Edit factory YAML</summary>
                <div className="section-title">
                  <h2>
                    <FileJson size={18} />
                    factory.yaml
                  </h2>
                  <Badge>{factory?.status ?? "Invalid"}</Badge>
                </div>
                <label className="sr-only" htmlFor="yaml-editor">
                  Factory YAML
                </label>
                <textarea
                  id="yaml-editor"
                  className="yaml-editor"
                  spellCheck={false}
                  value={yaml}
                  onChange={(e) => {
                    setYaml(e.target.value);
                    setEvaluation(null);
                    setValidation("");
                  }}
                />
                <div className="panel-footer">
                  <button
                    className="button secondary small"
                    onClick={() => {
                      try {
                        parseFactory(yaml);
                        setValidation(
                          "Valid schema. Qualification and evidence are separate checks.",
                        );
                        setError("");
                      } catch (e) {
                        setValidation("");
                        setError(String(e));
                      }
                    }}
                  >
                    <Check size={15} />
                    Validate YAML
                  </button>
                  <button
                    className="text-button"
                    onClick={() => download("factory.yaml", yaml)}
                  >
                    Download
                  </button>
                </div>
                {validation && (
                  <p className="validation" role="status">
                    {validation}
                  </p>
                )}
              </details>
              {factory && (
                <div id="factory-guardrails">
                  <GuardrailReviewPanel
                    factory={factory}
                    evaluation={evaluation ?? undefined}
                    candidate={selected}
                  />
                </div>
              )}
              <section className="panel simulator">
                <div className="section-title">
                  <div>
                    <h2>Gate evaluation</h2>
                  </div>
                  <label className="button secondary small">
                    <Upload size={15} />
                    Evaluate run JSON
                    <input
                      type="file"
                      accept=".json"
                      aria-label="Evaluate run JSON"
                      onChange={(e) => {
                        void load(e.target.files?.[0], "run");
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
                <p className="muted">
                  Simulations use a temporary qualified copy and invented
                  results. They do not qualify your draft or execute application
                  tests.
                </p>
                <div className="scenario-buttons">
                  <button
                    className="button secondary"
                    disabled={busy || !factory}
                    onClick={() => void simulate("missing")}
                  >
                    <Play size={14} />
                    Missing evidence
                  </button>
                  <button
                    className="button secondary"
                    disabled={busy || !factory}
                    onClick={() => void simulate("stale")}
                  >
                    Stale revision
                  </button>
                  <button
                    className="button secondary"
                    disabled={busy || !factory}
                    onClick={() => void simulate("outside")}
                  >
                    Outside the fence
                  </button>
                  <button
                    className="button secondary"
                    disabled={busy || !factory}
                    onClick={() => void simulate("passing")}
                  >
                    All reported checks pass
                  </button>
                </div>
                {evaluation && (
                  <div className="evaluation" aria-live="polite">
                    <div className="evaluation-heading">
                      <Badge
                        tone={
                          evaluation.status === "blocked" ? "amber" : "teal"
                        }
                      >
                        {evaluation.status === "blocked"
                          ? "Blocked"
                          : "Ready for handoff"}
                      </Badge>
                      <span>{runMode}</span>
                      <button
                        className="text-button"
                        onClick={() => download("evaluation.json", evaluation)}
                      >
                        Export decision trace
                      </button>
                    </div>
                    <div className="decision-list">
                      {evaluation.fence.map((c) => (
                        <div key={c.id} className={`decision ${c.status}`}>
                          <span>
                            {c.status === "pass" ? (
                              <Check size={15} />
                            ) : (
                              <X size={15} />
                            )}
                          </span>
                          <strong>{c.id}</strong>
                          <p>{c.reason}</p>
                        </div>
                      ))}
                    </div>
                    {evaluation.stages.map((s) => (
                      <details key={s.id} open={s.status === "blocked"}>
                        <summary>
                          <span>{s.name}</span>
                          <Badge
                            tone={
                              s.status === "blocked"
                                ? "amber"
                                : s.status === "pass"
                                  ? "teal"
                                  : "neutral"
                            }
                          >
                            {s.status}
                          </Badge>
                        </summary>
                        {s.checks.map((c) => (
                          <div key={c.id} className={`decision ${c.status}`}>
                            <strong>{c.id}</strong>
                            <p>{c.reason}</p>
                          </div>
                        ))}
                      </details>
                    ))}
                    <p className="limitation">
                      Reported evidence is not authenticated here. The host
                      verifies artifact bytes, producer identity, permissions,
                      and repository protections. Passing does not merge or
                      deploy.
                    </p>
                  </div>
                )}
              </section>
            </>
          )}
          {tab === "evidence" && (
            <>
              <div className="page-heading">
                <div>
                  <h1>Evidence library</h1>
                  <p className="subtitle">
                    Observations retain their source, revision, ownership, and
                    uncertainty.
                  </p>
                </div>
                <button
                  className="button secondary"
                  onClick={() => download("observations.json", corpus)}
                >
                  <ArrowDownToLine size={16} />
                  Export observations
                </button>
              </div>
              <div
                className="u-source-filters"
                role="group"
                aria-label="Filter observations by source"
              >
                {["github", "jira", "figma", "glean", "repository"].map((s) => (
                  <button
                    key={s}
                    className={source === s ? "selected" : ""}
                    aria-pressed={source === s}
                    onClick={() => setSource(source === s ? "all" : s)}
                  >
                    <strong>
                      {s === "glean"
                        ? "Glean / SharePoint"
                        : s === "github"
                          ? "GitHub"
                          : s === "jira"
                            ? "Jira"
                            : s === "figma"
                              ? "Figma"
                              : "Local repos"}
                    </strong>
                    <small>
                      {corpus.records.filter((r) => r.source === s).length}{" "}
                      records
                    </small>
                  </button>
                ))}
              </div>
              <div className="evidence-layout">
                <section className="panel">
                  <div className="evidence-toolbar">
                    <label className="search-field">
                      <Search size={17} />
                      <input
                        aria-label="Search evidence"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Find a source, repository, team, or work item…"
                      />
                    </label>
                    <button
                      className="text-button"
                      onClick={() => {
                        setSource("all");
                        setQuery("");
                      }}
                    >
                      Clear filters
                    </button>
                  </div>
                  <div className="evidence-count">
                    {filtered.length} observations{" "}
                    {source !== "all" && `from ${source}`}
                  </div>
                  <div className="record-list">
                    {filtered.slice(0, 200).map((r) => (
                      <button
                        key={r.id}
                        className={`record-row ${record?.id === r.id ? "selected" : ""}`}
                        onClick={() => setRecord(r)}
                      >
                        <span className="source-letter mini">
                          {r.source[0].toUpperCase()}
                        </span>
                        <span>
                          <strong>{r.title}</strong>
                          <small>
                            {r.repository} · {r.workItem}
                          </small>
                        </span>
                        <Badge>{r.authority}</Badge>
                      </button>
                    ))}
                    {!filtered.length && (
                      <p className="empty">
                        No matching observations. Clear filters or import a
                        collection.
                      </p>
                    )}
                    {filtered.length > 200 && (
                      <p className="muted">
                        Showing 200 of {filtered.length}. Narrow the search to
                        inspect more.
                      </p>
                    )}
                  </div>
                </section>
                <aside className="panel evidence-detail">
                  {record ? (
                    <>
                      <div className="section-title">
                        <Badge tone="teal">{record.source}</Badge>
                        <button
                          className="icon-button"
                          aria-label="Close evidence detail"
                          onClick={() => setRecord(null)}
                        >
                          <X size={17} />
                        </button>
                      </div>
                      <h2>{record.title}</h2>
                      <blockquote>{record.excerpt}</blockquote>
                      <EvidenceUnderstanding
                        corpus={corpus}
                        record={record}
                        candidates={candidates}
                        onEvidence={showEvidence}
                        onCandidate={(candidate) => {
                          setSelectedId(candidate.id);
                          setTab("discover");
                        }}
                      />
                      <dl>
                        {[
                          ["Source", record.locator],
                          ["Revision", record.revision],
                          ["Recorded", record.observedAt],
                          ["Owner", record.team],
                          ["Authority", record.authority],
                          ["Evidence ID", record.id],
                        ].map(([k, v]) => (
                          <div key={k}>
                            <dt>{k}</dt>
                            <dd>{v}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="limitation">
                        Authority is a source annotation. Confirm the actual
                        decision owner before using it as policy.
                      </p>
                    </>
                  ) : (
                    <div className="detail-empty">
                      <Layers size={32} />
                      <h3>No observation selected</h3>
                      <p>
                        Select an observation to inspect the excerpt and
                        provenance.
                      </p>
                    </div>
                  )}
                </aside>
              </div>
            </>
          )}
          {tab === "gardener" && (
            <>
              <div className="page-heading">
                <div>
                  <h1>Policy proposals</h1>
                  <p className="subtitle">
                    Review policy changes proposed from recurring corrections.
                  </p>
                </div>
                <button
                  className="button secondary"
                  onClick={() => download("gardener-proposals.json", proposals)}
                >
                  <ArrowDownToLine size={16} />
                  Export proposals
                </button>
              </div>
              <div className="u-proposals">
                {proposals.map((p) => (
                  <section className="panel proposal" key={p.id}>
                    <div className="section-title">
                      <Badge tone="amber">
                        {p.occurrences} distinct corrections
                      </Badge>
                      <Leaf size={19} />
                    </div>
                    <h2>{p.title}</h2>
                    <ProposalUnderstanding
                      corpus={corpus}
                      ids={p.evidenceRefs}
                      onEvidence={showEvidence}
                    />
                    <h3>Required validation</h3>
                    <ol>
                      {p.qualification.map((q) => (
                        <li key={q}>{q}</li>
                      ))}
                    </ol>
                    <p className="muted">
                      Status: proposed. No policy change has been applied.
                    </p>
                  </section>
                ))}
                {!proposals.length && (
                  <div className="panel empty">
                    <h2>No corrections classified yet</h2>
                    <p>
                      Import correction observations with a failure:category tag
                      to generate proposals by failure category.
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
          {tab === "learn" && (
            <>
              <div className="page-heading">
                <div>
                  <h1>Reference</h1>
                  <p className="subtitle">
                    Factory concepts, verification methods, and supported import
                    formats.
                  </p>
                  <p>
                    <a href="/pilot.html">
                      Public-repository execution report: gate results,
                      assertion failures, policy, and event ledger.
                    </a>
                  </p>
                </div>
                <BookOpen size={42} />
              </div>
              <section
                className="understanding u-task-guide"
                aria-label="Task guide"
              >
                <h2>Start with the decision you need to make</h2>
                {[
                  [
                    "discover",
                    "Is this process repeatable?",
                    "Compare distinct work items, inspect conflicting evidence, and confirm inferred handoffs with the teams involved.",
                  ],
                  [
                    "factory",
                    "Is this factory ready to use?",
                    "Review stage responsibilities and guardrail rationale. Resolve missing justification before qualification.",
                  ],
                  [
                    "evidence",
                    "What supports this conclusion?",
                    "Open the source excerpt, follow explicit contradictions, and inspect the history of the same work item.",
                  ],
                  [
                    "gardener",
                    "Should this rule change?",
                    "Read the reported failures, define a proposed check, and require negative cases and historical replay before adoption.",
                  ],
                ].map(([target, question, instruction]) => (
                  <div key={target}>
                    <button
                      className="text-button"
                      onClick={() => setTab(target as Tab)}
                    >
                      {question}
                    </button>
                    <p>{instruction}</p>
                  </div>
                ))}
                <div>
                  <a href="/pilot.html">Can this change proceed?</a>
                  <p>
                    Inspect the selected attempt's blocking decision,
                    verification results, and required next action. Follow the
                    event log to reconstruct execution.
                  </p>
                </div>
              </section>
              <div className="u-glossary">
                {[
                  [
                    "Discovery",
                    "Collect bounded evidence from repositories, work items, design decisions, and review history. Record unknowns. Infer candidate loops, then validate them with the team.",
                  ],
                  [
                    "Qualified workflow",
                    "A repeatable process with an explicit trigger, inputs, owner, steps, acceptance criteria, and evidence. A frequent practice is still a candidate until qualified.",
                  ],
                  [
                    "Fence: execution limits",
                    "Executable limits on scope and authority. Types, architectural rules, static checks, repository permissions, budgets, and gates should enforce what prompts cannot guarantee.",
                  ],
                  [
                    "Gardener: policy maintenance",
                    "A maintenance loop that traces recurring failures to structural improvements. Each proposal needs a counterexample, a valid example, historical replay, and owner review.",
                  ],
                  [
                    "Verification and validation",
                    "Verification checks that the artifact meets the specified rules. Validation asks whether those rules and the resulting behavior meet the actual need. Both require evidence.",
                  ],
                  [
                    "Harness portability",
                    "The CLI, JSON contracts, YAML factory, and skill are portable. MCP is an optional interface. Each host must supply a sandbox, trustworthy evidence, and permission enforcement.",
                  ],
                ].map(([title, body]) => (
                  <details key={title}>
                    <summary>{title}</summary>
                    <p>{body}</p>
                  </details>
                ))}
              </div>
              <section className="panel guide-checks">
                <h2>Verification methods</h2>
                <p className="muted">
                  Select checks for specific failure modes. Document coverage
                  and known gaps for each method.
                </p>
                <div
                  className="understanding u-table-scroll"
                  role="region"
                  aria-label="Verification methods table"
                  tabIndex={0}
                >
                  <table className="u-table">
                    <thead>
                      <tr>
                        <th>Method</th>
                        <th>What it helps establish</th>
                        <th>What still needs review</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        [
                          "Architecture and types",
                          "Disallowed dependencies and type violations can be detected before execution.",
                          "Runtime behavior and unmodeled dependencies remain outside these checks.",
                        ],
                        [
                          "Unit and property tests",
                          "Concrete examples and generated inputs exercise specified behavior and invariants.",
                          "The assertions and input generators may omit important requirements or edge cases.",
                        ],
                        [
                          "Contracts and integration",
                          "Components meet shared interface expectations and work together in the tested setup.",
                          "Untested consumers, substituted dependencies, and production configuration can differ.",
                        ],
                        [
                          "User journeys and accessibility",
                          "Representative tasks and accessibility rules work through the application.",
                          "Automated checks do not cover every assistive technology or user need.",
                        ],
                        [
                          "Mutation and adversarial tests",
                          "Verification detects selected deliberate faults and hostile inputs.",
                          "Surviving faults need investigation; detected faults do not establish complete coverage.",
                        ],
                        [
                          "Formal checks and owner review",
                          "Explicit invariants hold under stated assumptions; an owner assesses intent and residual risk.",
                          "The model can omit real behavior, and review still needs authenticated authority and source evidence.",
                        ],
                      ].map(([method, establishes, limit]) => (
                        <tr key={method}>
                          <th scope="row">{method}</th>
                          <td>{establishes}</td>
                          <td>{limit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel">
                <h2>Observation imports</h2>
                <p className="muted">
                  Use the example collection as the normalized JSON contract for
                  Jira, Figma, Glean / SharePoint, and repository observations.
                  The CLI also reads GitHub PR JSON and scans local repository
                  metadata. Live service synchronization is not implemented.
                </p>
                <div className="scenario-buttons">
                  <button
                    className="button secondary"
                    onClick={() =>
                      download("observations-example.json", demoCorpus)
                    }
                  >
                    Download import example
                  </button>
                  <button
                    className="button secondary"
                    onClick={() => {
                      setCorpus(demoCorpus);
                      setRecord(null);
                      setEvaluation(null);
                      setYaml(
                        factoryYaml(draftFactory(discover(demoCorpus)[0])),
                      );
                      try {
                        localStorage.removeItem("factory-corpus-v1");
                      } catch {}
                      setNotice("Synthetic example data loaded.");
                    }}
                  >
                    Load example data
                  </button>
                </div>
              </section>
            </>
          )}
          <footer className="page-footer">
            <span>
              <Activity size={13} /> Factory Workbench
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
