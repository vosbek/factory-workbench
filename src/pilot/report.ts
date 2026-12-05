import type { PilotEvent } from "./journal";
import type { Evaluation } from "../core/factory";
import type { Factory } from "../core/schema";
import { renderTransitions, type TransitionSnapshot } from "./transitions";
import { workspaceShell, workspaceInspector } from "./workspace";
import { artifactHref } from "../../public/readable.js";

export interface CheckExecution {
  runId: string;
  attempt: number;
  kind: "static" | "behavior";
  exitCode: number;
  durationMs: number;
  artifact: string;
  tests?: {
    name: string;
    kind: string;
    passed: boolean;
    examples: number;
    error?: string;
  }[];
}
export interface PilotRun {
  id: string;
  name: string;
  exercise: string;
  attempts: number;
  outcome: "awaiting-owner" | "fence-blocked" | "verification-failed";
  evaluations: Evaluation[];
  checks: CheckExecution[];
}
export interface PilotReport {
  execution?: {
    invocations?: number;
    mode: "coding-cli";
    provider: string;
    status: string;
    reason: string;
    baseline: string;
  };
  sessionId: string;
  startedAt: string;
  finishedAt: string;
  repository: string;
  commit: string;
  sourceUrl: string;
  factoryDigest: string;
  events: PilotEvent[];
  runs: PilotRun[];
  integrity: { events: number; head: string };
  artifacts: { path: string; sha256: string; bytes: number }[];
}

export function renderPilot(
  report: PilotReport,
  factory: Factory,
  transitions: TransitionSnapshot[],
): string {
  const esc = (v: unknown) =>
    String(v).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c]!,
    );
  const code = (v: unknown) => `<code>${esc(v)}</code>`;
  const link = (path: string, label: string) =>
    `<a href="${esc(artifactHref(path))}">${esc(label)}</a>`;
  const status = (value: string, kind = "neutral") =>
    `<span class="result ${kind}">${esc(value)}</span>`;
  const eventLink = (event: PilotEvent) =>
    `<button class="text-button" data-event="${event.sequence}">#${event.sequence}</button>`;
  const attempts = report.runs.flatMap((run) =>
    run.evaluations.map((evaluation, index) => ({
      run,
      evaluation,
      attempt: index + 1,
    })),
  );
  const technical = report.runs.filter((r) =>
    r.evaluations
      .at(-1)
      ?.stages.filter(
        (s) =>
          !factory.stages.find((f) => f.id === s.id)?.checks.includes("human"),
      )
      .every((s) => s.status === "pass"),
  ).length;
  const checks = report.runs.flatMap((r) => r.checks);
  const failures = checks.flatMap((c) =>
    (c.tests ?? []).filter((t) => !t.passed),
  );
  const rejected = report.events.filter((e) => e.type === "write.prevented");
  const blocking = (ev: Evaluation) => {
    const fence = ev.fence.filter((d) => d.status === "blocked");
    if (fence.length) return fence.map((d) => d.reason).join(" ");
    const stage = ev.stages.find((s) => s.status === "blocked");
    if (!stage) return "No reported gate failures.";
    const reasons = new Map<string, string[]>();
    for (const check of stage.checks.filter((c) => c.status === "blocked")) {
      reasons.set(check.reason, [
        ...(reasons.get(check.reason) ?? []),
        check.id,
      ]);
    }
    return [...reasons]
      .map(([reason, checks]) => `${checks.join(", ")}: ${reason}`)
      .join(" ");
  };
  const trace = (runId: string, attempt: number) =>
    `<button class="text-button" data-run="${esc(runId)}" data-attempt="${attempt}">Trace</button>`;
  const attemptRows = attempts
    .map(({ run, evaluation, attempt }) => {
      const fenced = evaluation.fence.some((c) => c.status === "blocked");
      const state = fenced
        ? "Scope rejected"
        : evaluation.nextStage === "handoff"
          ? "Owner approval missing"
          : `Failed at ${evaluation.nextStage}`;
      return `<tr><th scope="row"><a href="#${esc(run.id)}">${esc(run.id)}</a> / ${attempt}</th>${factory.stages
        .map((stage) => {
          const s = evaluation.stages.find((s) => s.id === stage.id);
          return `<td>${!s || s.status === "waiting" ? status("WAIT") : s.status === "pass" ? status("PASS", "pass") : stage.checks.includes("human") ? status("MISSING", "pending") : status("FAIL", "fail")}</td>`;
        })
        .join(
          "",
        )}<td>${esc(state)}</td><td>${link(`runs/${run.id}/attempt-${attempt}/evaluation.json`, "Decision")} · ${trace(run.id, attempt)}</td></tr>`;
    })
    .join("");
  const runSections = report.runs
    .map((run) => {
      const hasFailure = run.checks.some((c) => c.exitCode !== 0);
      const names = [
        ...new Set(
          run.checks.flatMap((c) => c.tests?.map((t) => t.name) ?? []),
        ),
      ];
      const table = run.checks.length
        ? `<details ${hasFailure ? "open" : ""}><summary>Check results and command outputs</summary><div class="table-wrap"><table><caption>Check groups by attempt; each status links to its command output.</caption><thead><tr><th scope="col">Check</th><th scope="col">Kind</th>${run.evaluations.map((_, i) => `<th scope="col">Attempt ${i + 1}</th>`).join("")}</tr></thead><tbody><tr><th scope="row">Source syntax: node --check</th><td>static</td>${run.evaluations
            .map((_, i) => {
              const c = run.checks.find(
                (c) => c.attempt === i + 1 && c.kind === "static",
              );
              return `<td>${c ? link(c.artifact, c.exitCode === 0 ? "PASS" : "FAIL") : "Not run"}</td>`;
            })
            .join("")}</tr>${names
            .map(
              (name) =>
                `<tr><th scope="row">${esc(name)}</th><td>${esc(run.checks.flatMap((c) => c.tests ?? []).find((t) => t.name === name)!.kind)}</td>${run.evaluations
                  .map((_, i) => {
                    const c = run.checks.find(
                        (c) => c.attempt === i + 1 && c.kind === "behavior",
                      ),
                      t = c?.tests?.find((t) => t.name === name);
                    return `<td class="${t && !t.passed ? "failed-cell" : ""}">${t && c ? link(c.artifact, t.passed ? "PASS" : "FAIL") : "Not run"}</td>`;
                  })
                  .join("")}</tr>`,
            )
            .join("")}</tbody></table></div></details>`
        : "<p>No check commands were dispatched for this run.</p>";
      const failureDetails = run.checks
        .flatMap((c) =>
          (c.tests ?? [])
            .filter((t) => !t.passed)
            .map(
              (t) =>
                `<details class="assertion" open><summary>Attempt ${c.attempt}: ${esc(t.name)}</summary><pre>${esc(t.error ?? "No assertion message recorded.")}</pre></details>`,
            ),
        )
        .join("");
      return `<section class="run-section" id="${esc(run.id)}"><h3>${esc(run.id)} — ${esc(run.name)}</h3><p>${esc(run.exercise)}</p>${run.evaluations
        .map((ev, i) => {
          const prefix = `runs/${run.id}/attempt-${i + 1}`;
          const revision = report.events.find(
            (e) =>
              e.runId === run.id &&
              e.attempt === i + 1 &&
              e.type === "gates.evaluated",
          )?.details.revision;
          return `<p class="attempt-note"><strong>Attempt ${i + 1}.</strong> ${esc(blocking(ev))} <span class="evidence-links">${link(`${prefix}/run.json`, "Run input")} · ${link(`${prefix}/evaluation.json`, "Gate decision")} · ${trace(run.id, i + 1)}${run.checks.some((c) => c.attempt === i + 1) ? ` · ${link(`${prefix}/source.js`, "Source snapshot")}` : ""}</span><small>Content revision ${code(revision ?? "not recorded")}</small></p>`;
        })
        .join(
          "",
        )}${table}${failureDetails}${run.id === "repair" ? "<p>The repair restored the pinned source in a new snapshot. All technical evidence was regenerated at the new content revision. This was a scripted restoration, not an agent-generated fix.</p>" : ""}</section>`;
    })
    .join("");
  const policyRows: [string, string, string][] = [
    [
      "Repository",
      factory.fence.repositories.join(", "),
      "Repository declaration checked before controlled writes.",
    ],
    [
      "Allowed paths",
      factory.fence.allowedPathPrefixes.join(", "),
      "Writes must also appear in the attempt’s declared changed-file list.",
    ],
    [
      "Denied paths",
      factory.fence.deniedPathPrefixes.join(", "),
      "Denied prefix takes precedence; traversal and symlink paths rejected.",
    ],
    [
      "Write budget",
      `${factory.fence.maxFiles} files / attempt`,
      "Limit applies to declared changed files.",
    ],
    [
      "Retry budget",
      `${factory.fence.maxAttempts} attempts`,
      "Controller stops at the configured limit.",
    ],
    [
      "Evidence age",
      `${factory.fence.maxEvidenceAgeHours} hours`,
      "Also requires exact content revision and policy fingerprint.",
    ],
    [
      "Producers",
      factory.fence.producers.join(", "),
      "Role names are allowlisted; identities are not authenticated.",
    ],
    [
      "Human reviewer",
      factory.fence.reviewers.join(", "),
      "No approval was supplied in this session.",
    ],
  ];
  const importantTypes = new Set([
    "fault.injected",
    "repair.started",
    "repair.applied",
    "write.prevented",
    "file.unchanged",
    "owner.pending",
    "gardener.proposed",
  ]);
  const keyEvents = report.events.filter((e) => importantTypes.has(e.type));
  const totalMs = checks.reduce((n, c) => n + c.durationMs, 0);
  const json = JSON.stringify(report).replace(/</g, "\\u003c");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(report.repository)} — factory execution report</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/product-tokens.css"><link rel="stylesheet" href="/pilot-report.css"><link rel="stylesheet" href="/workspace.css"><link rel="stylesheet" href="/readable.css"></head><body><a class="skip" href="#results">Skip to results</a>${workspaceShell(report)}<main id="report-content">
<div class="report-heading"><p class="report-type">PUBLIC REPOSITORY PILOT</p>
<h1>${esc(report.repository)}: factory execution report</h1>
<p class="report-description">Controlled local exercises against a pinned source revision. No upstream writes.</p></div>
<dl class="metadata"><dt>Source</dt><dd><a href="${esc(report.sourceUrl)}">${code(report.commit)}</a></dd><dt>Session</dt><dd>${code(report.sessionId)}</dd><dt>Window</dt><dd>${esc(report.startedAt)} — ${esc(report.finishedAt)} (UTC)</dd><dt>Method</dt><dd>Three scripted exercises against a pinned source snapshot. Purpose-written acceptance checks; upstream test suite not run.</dd></dl>
<section id="results"><h2>Results</h2><p>${technical} of ${report.runs.length} runs passed technical gates; owner approval is still missing. ${rejected.length} proposed write was rejected before modification. The seeded change failed ${failures.length} check groups; the restored source passed.</p><div class="table-wrap"><table class="attempts"><caption>Attempt outcomes. PASS = accepted evidence; FAIL = rejected evidence; MISSING = required approval absent; WAIT = stage not evaluated after an earlier block.</caption><thead><tr><th scope="col">Run / attempt</th>${factory.stages.map((s) => `<th scope="col">${esc(s.id)}</th>`).join("")}<th scope="col">Stopping condition</th><th scope="col">Evidence</th></tr></thead><tbody>${attemptRows}</tbody></table></div><p class="note">The evaluator reports all final attempts as blocked. Technical success does not satisfy the human gate. A fence rejection precedes stage evaluation, so the rejected run’s stages are WAIT even though intake documents were recorded.</p></section>
${renderTransitions(report, factory, transitions)}
<section id="evidence"><h2>Execution evidence</h2><p>${checks.length} check subprocesses: ${checks.filter((c) => c.exitCode === 0).length} exited 0; ${checks.filter((c) => c.exitCode !== 0).length} exited nonzero. Total command time ${totalMs.toFixed(1)} ms. Each attempt retains its input, source snapshot where checked, gate decision, and command output.</p>${runSections}</section>
<section id="policy"><h2>Policy and enforcement</h2><p>${link("factory.yaml", "Factory policy")}. Status ${code(factory.status)} is a local experiment setting, not upstream authorization.</p><div class="table-wrap"><table><caption>Configured fence and the controller’s enforcement boundary.</caption><thead><tr><th scope="col">Constraint</th><th scope="col">Configured value</th><th scope="col">Enforcement / limitation</th></tr></thead><tbody>${policyRows.map(([name, value, note]) => `<tr><th scope="row">${esc(name)}</th><td>${code(value)}</td><td>${esc(note)}</td></tr>`).join("")}</tbody></table></div><p>The write guard controls this runner’s writes in fresh snapshots. It is not an OS sandbox and does not constrain another harness or a hostile concurrent process.</p><h3>Recorded decisions</h3><div class="table-wrap"><table><thead><tr><th scope="col">Event</th><th scope="col">Run / attempt</th><th scope="col">Loop / stage</th><th scope="col">Decision or state change</th></tr></thead><tbody>${keyEvents.map((e) => `<tr><td>${eventLink(e)}</td><td>${esc(e.runId)} / ${e.attempt}</td><td>${esc(e.loop)} / ${esc(e.stage)}</td><td>${esc(e.summary)}</td></tr>`).join("")}</tbody></table></div></section>
<section id="events"><h2>Event ledger</h2><p>${report.events.length} recorded controller events. Filter by run, attempt, stage, loop, or text; expand a row for readable details and optional raw data. Elapsed time is relative to session start. Timestamps are UTC.</p><form class="filters" onsubmit="return false"><label for="run-filter">Run</label><select id="run-filter"><option value="all">All</option><option value="collection">Collection</option>${report.runs.map((r) => `<option value="${esc(r.id)}">${esc(r.id)}</option>`).join("")}</select><label for="attempt-filter">Attempt</label><select id="attempt-filter"><option value="all">All</option>${[
    ...new Set(report.events.map((e) => e.attempt)),
  ]
    .sort((a, b) => a - b)
    .map((a) => `<option>${a}</option>`)
    .join(
      "",
    )}</select><label for="stage-filter">Stage</label><select id="stage-filter"><option value="all">All</option>${factory.stages
    .map((s) => s.id)
    .concat(["collect", "learn"])
    .map((s) => `<option>${esc(s)}</option>`)
    .join(
      "",
    )}</select><label for="loop-filter">Loop</label><select id="loop-filter"><option value="all">All</option>${["collection", "delivery", "repair", "gardener"].map((s) => `<option>${s}</option>`).join("")}</select><label for="event-search">Search</label><input id="event-search" type="search" placeholder="Type, path, assertion, hash…"><label class="check-label"><input id="attention-only" type="checkbox">Failures and stops only</label><button type="button" id="reset-filters">Reset</button></form><div class="ledger-controls"><button id="next-event">Step through events</button><button id="show-all">Show all events</button><span id="event-count" role="status"></span><a href="events.jsonl" download>Complete event log (JSONL)</a><a href="events.csv" download>CSV</a></div><div class="table-wrap ledger-wrap" tabindex="0" aria-label="Event ledger table"><table class="ledger"><thead><tr><th scope="col">#</th><th scope="col">UTC / elapsed</th><th scope="col">Run / try</th><th scope="col">Loop / stage</th><th scope="col">Event / details</th></tr></thead><tbody id="event-list"></tbody></table></div><noscript><p>Enable JavaScript to filter the ledger, or download the complete JSONL/CSV log.</p></noscript></section>
<section id="limits"><h2>Assessment and limitations</h2><p>This session demonstrates detection of one seeded regression, complete re-verification after restoration, and prevention of one forbidden write. It does not establish production readiness or generalize to other repositories.</p><ul><li><strong>Test scope.</strong> Six unit groups, one contract group, and two bounded property groups. The property groups plan 256 flag combinations and 64 nesting sequences; a failing group stops at its first assertion. Node syntax checking is not full static analysis.</li><li><strong>Execution.</strong> Task selection, fault injection, and repair were scripted. No autonomous agent, upstream change, merge, or deployment occurred.</li><li><strong>Authority.</strong> Producer names and policy qualification are local declarations. No authenticated human approval or protected policy store is implemented.</li><li><strong>Audit integrity.</strong> ${report.integrity.events} hash-linked events verified against the saved head. This detects edits relative to that head, not a writer who recomputes the entire chain. The ledger covers instrumented controller actions, not OS activity.</li><li><strong>Learning.</strong> The gardener proposed retaining truthiness/property checks. One injected fault is not evidence of recurrence. ${link("gardener.json", "Gardener proposal")}; no policy changes applied.</li></ul><details><summary>Observed stage durations</summary><p>All attempts summed by run. Excludes human waiting; not a performance benchmark.</p><figure><img src="stage-time.svg" alt="Observed controller time by stage and run, summed across attempts, in milliseconds."><figcaption><a href="stage-time.svg" download>SVG</a> · <a href="stage-time.png" download>PNG</a>. Durations include local filesystem and process overhead.</figcaption></figure></details><p><strong>Next validation:</strong> run the upstream suite on a non-seeded change, verify complete diffs outside the agent’s control, and test enforcement inside the intended harness with authenticated reviewers.</p></section>
<section id="artifacts"><h2>Artifacts and reproduction</h2><p>${link("inventory.json", "Repository inventory")} · ${link("manifest.json", "Artifact hashes")} · ${link("source/factory-acceptance.mjs", "Acceptance verifier")} · ${link("source/index.js", "Pinned source")} · ${link("source-license.txt", "Source license")}</p><dl class="metadata"><dt>Policy SHA-256</dt><dd>${code(report.factoryDigest)}</dd><dt>Journal head</dt><dd>${code(report.integrity.head)}</dd></dl><p>Source checkout must match the pinned commit and be clean. Python with Matplotlib is required for chart exports. A new execution creates a new session; regenerating HTML preserves the original data and evidence.</p><pre>npm run pilot:public   # execute the three controlled exercises
npm run pilot:report   # regenerate report HTML from retained evidence</pre><details><summary>Artifact manifest (${report.artifacts.length} files)</summary><div class="table-wrap"><table><thead><tr><th scope="col">Artifact</th><th scope="col">Bytes</th><th scope="col">SHA-256</th></tr></thead><tbody>${report.artifacts.map((a) => `<tr><td>${link(a.path, a.path)}</td><td class="numeric">${a.bytes}</td><td>${code(a.sha256)}</td></tr>`).join("")}</tbody></table></div></details></section>
<footer>Generated from retained execution data. HTML presentation is excluded from the recorded artifact hashes.</footer></main>${workspaceInspector()}<script type="application/json" id="pilot-data">${json}</script><script type="module" src="/pilot-report.js"></script></body></html>`;
}
