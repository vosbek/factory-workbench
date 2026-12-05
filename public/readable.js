// Shared, deterministic presentation for both generated pages and the browser.
// All source strings are escaped; links are limited to known, safe artifact paths.
export const escapeText = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const safe = (path) =>
  typeof path === "string" &&
  path.length > 0 &&
  !/^[\/]|[\\:%?#\x00-\x1f]/.test(path) &&
  path.split("/").every((p) => p && p !== "." && p !== "..");
export function artifactHref(path) {
  if (!safe(path)) throw new Error("Unsafe artifact path");
  return /\.json$/.test(path) ? "views/" + path + ".html" : path;
}
const names = {
  runId: "Run",
  factoryDigest: "Policy fingerprint",
  artifactDigest: "Artifact fingerprint",
  previousHash: "Previous event fingerprint",
  hash: "Event fingerprint",
  sha256: "SHA-256 fingerprint",
  revision: "Content revision",
  changedFiles: "Proposed files",
  evidenceCount: "Evidence items",
  recordedAt: "Recorded at",
  evaluatedAt: "Evaluated at",
  recorded: "Recorded",
  exitCode: "Exit code",
  durationMs: "Duration (milliseconds)",
  hypothetical: "Hypothetical evaluation",
  proposed: "Proposed change",
  evaluation: "Gate evaluation",
  policyChangesApplied: "Policy changes applied",
  nextStage: "Next required stage",
  evidenceIds: "Evidence identifiers",
  evidenceRefs: "Supporting observations",
  maxAttempts: "Attempt limit",
  maxFiles: "File limit",
  maxEvidenceAgeHours: "Maximum evidence age (hours)",
  allowedPathPrefixes: "Allowed paths",
  deniedPathPrefixes: "Denied paths",
  matchesUpstream: "Matches upstream source",
  upstreamWrites: "Upstream writes",
  sourceSha256: "Source fingerprint",
  previousAttempt: "Previous attempt",
  requiresOwnerReview: "Requires owner review",
  notRun: "Not run",
};
export const humanLabel = (key) =>
  (Object.hasOwn(names, key) ? names[key] : undefined) ??
  String(key)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[._-]/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
const statuses = {
  pass: "Passed",
  fail: "Failed",
  blocked: "Blocked",
  waiting: "Not reached",
  conditional: "Conditional",
  denied: "Forbidden",
  unsupported: "Unsupported",
  "not-run": "Not run",
  "ready-for-handoff": "Ready for handoff",
  "awaiting-owner": "Awaiting owner review",
  "fence-blocked": "Scope rejected",
  "proposal-only": "Proposal only",
  qualified: "Qualified (declared)",
  draft: "Draft",
};
function outcome(value) {
  const label =
    (Object.hasOwn(statuses, value) ? statuses[value] : undefined) ??
    String(value ?? "Not reported");
  const tone = ["pass", "fail", "blocked", "waiting"].includes(value)
    ? value
    : "neutral";
  return `<span class="readable-status ${tone}">${escapeText(label)}</span>`;
}
function file(path, options) {
  return options.files?.has(path) && safe(path)
    ? `<a href="${escapeText(artifactHref(path))}">${escapeText(path)}</a>`
    : escapeText(path ?? "Not recorded");
}
function table(caption, headers, rows) {
  return `<div class="table-wrap"><table class="readable-table"><caption>${escapeText(caption)}</caption><thead><tr>${headers.map((h) => `<th scope="col">${escapeText(h)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}
function decisions(items, options) {
  return table(
    "Each decision retains its recorded explanation.",
    ["Rule or check", "Result", "Explanation"],
    items.map(
      (d) =>
        `<tr><th scope="row">${escapeText(humanLabel(d.id ?? "Check"))}</th><td>${outcome(d.status)}</td><td>${escapeText(d.reason ?? "No explanation recorded.")}${d.evidenceIds?.length ? `<small>Evidence: ${d.evidenceIds.map(escapeText).join(", ")}</small>` : ""}</td></tr>`,
    ),
  );
}
export function rawDisclosure(value, label = "Developer data · raw JSON") {
  return `<details class="raw-data"><summary>${escapeText(label)}</summary><pre>${escapeText(JSON.stringify(value, null, 2))}</pre></details>`;
}
export function renderReadable(value, options = {}, depth = 0) {
  const esc = escapeText,
    next = (v) => renderReadable(v, options, depth + 1);
  if (value === null)
    return '<span class="readable-empty">Not recorded (null)</span>';
  if (value === undefined)
    return '<span class="readable-empty">Not provided</span>';
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return esc(value);
  if (typeof value === "string") {
    if (value === "") return '<span class="readable-empty">Empty string</span>';
    if (options.files?.has(value)) return file(value, options);
    if (/^\d{4}-\d\d-\d\dT.*Z$/.test(value))
      return `<time datetime="${esc(value)}">${esc(value.replace("T", " ").replace(/Z$/, " UTC"))}</time>`;
    if (/^[a-f0-9]{40,64}$/.test(value)) return `<code>${esc(value)}</code>`;
    return esc(value);
  }
  if (depth > 7)
    return '<p class="readable-empty">Additional nested detail is available in the raw download.</p>';
  if (Array.isArray(value)) {
    if (!value.length)
      return '<span class="readable-empty">None recorded</span>';
    if (
      value.every(
        (v) => v && typeof v === "object" && "status" in v && "reason" in v,
      )
    )
      return (
        decisions(value.slice(0, 200), options) +
        (value.length > 200
          ? `<p>Showing 200 of ${value.length} decisions. The raw download contains all decisions.</p>`
          : "")
      );
    return `<ul class="readable-list">${value
      .slice(0, 200)
      .map((v) => `<li>${next(v)}</li>`)
      .join(
        "",
      )}</ul>${value.length > 200 ? `<p>Showing 200 of ${value.length} items. The raw download contains all items.</p>` : ""}`;
  }
  if (Array.isArray(value.fence) && Array.isArray(value.stages)) {
    return `<div class="readable-evaluation"><p><strong>Overall result:</strong> ${outcome(value.status)}. <strong>Next required stage:</strong> ${esc(value.nextStage ?? "None reported")}.</p><p class="note">A later stage marked “Not reached” was not accepted after an earlier block. Its listed checks explain the evidence requirements.</p><h3>Scope and policy decisions</h3>${decisions(value.fence, options)}<h3>Stage requirements</h3>${value.stages.map((s) => `<div class="readable-stage"><h4>${esc(s.name ?? s.id)} — ${outcome(s.status)}</h4>${decisions(s.checks ?? [], options)}</div>`).join("")}${value.limitations ? `<h3>Limits of this decision</h3>${next(value.limitations)}` : ""}</div>`;
  }
  if (typeof value.executable === "string" && "exitCode" in value) {
    let stdout = value.stdout;
    try {
      stdout = JSON.parse(stdout);
    } catch {
      /* Plain command output remains text. */
    }
    return `<div class="readable-command"><p><strong>Command result:</strong> ${value.exitCode === 0 ? "Completed successfully" : `Exited with code ${esc(value.exitCode)}`}. Duration: ${esc(value.durationMs ?? "not recorded")} ms.</p><dl class="readable-fields"><dt>Executable</dt><dd><code>${esc(value.executable)}</code></dd><dt>Arguments</dt><dd>${next(value.args ?? [])}</dd></dl><h3>Standard output</h3>${typeof stdout === "string" ? (stdout ? `<pre>${esc(stdout)}</pre>` : "<p>No standard output.</p>") : next(stdout)}<h3>Standard error</h3>${value.stderr ? `<pre>${esc(value.stderr)}</pre>` : "<p>No standard error output.</p>"}</div>`;
  }
  if (Array.isArray(value.cases)) {
    return `<div class="readable-suite"><p>${esc(value.suite ?? "Recorded check results")}</p>${table(
      "Property example counts are planned; failing groups may stop at their first failed assertion.",
      ["Check", "Kind", "Result", "Planned examples"],
      value.cases.map(
        (c) =>
          `<tr><th scope="row">${esc(c.name)}</th><td>${esc(c.kind)}</td><td>${c.passed === true ? outcome("pass") : c.passed === false ? outcome("fail") : "Not reported"}</td><td>${esc(c.examples ?? "Not reported")}</td></tr>`,
      ),
    )}${value.cases
      .filter((c) => c.error)
      .map(
        (c) =>
          `<details class="assertion" open><summary>${esc(c.name)}</summary><pre>${esc(c.error)}</pre></details>`,
      )
      .join("")}</div>`;
  }
  if (Array.isArray(value.changedFiles) && Array.isArray(value.evidence)) {
    return `<div class="readable-run"><dl class="readable-fields"><dt>Run</dt><dd>${esc(value.id)}</dd><dt>Repository</dt><dd>${esc(value.repository)}</dd><dt>Author</dt><dd>${esc(value.author)}</dd><dt>Attempt</dt><dd>${esc(value.attempt)}</dd><dt>Content revision</dt><dd><code>${esc(value.revision)}</code></dd><dt>Proposed files</dt><dd>${next(value.changedFiles)}</dd></dl>${next({ factoryDigest: value.factoryDigest })}<h3>Evidence supplied for this attempt</h3>${
      value.evidence.length
        ? table(
            "Reported evidence, bound to the run revision. Producer names are declarations, not authenticated identities.",
            ["Stage / check", "Result", "Recorded explanation", "Artifact"],
            value.evidence.map(
              (e) =>
                `<tr><th scope="row">${esc(e.stage)} / ${esc(e.kind)}</th><td>${outcome(e.result)}</td><td>${esc(e.summary)}<small>Producer: ${esc(e.producer)} · ${esc(e.recordedAt)}</small></td><td>${file(e.artifact, options)}<details><summary>Evidence identity and binding</summary>${next({ id: e.id, revision: e.revision, factoryDigest: e.factoryDigest, artifactDigest: e.artifactDigest })}</details></td></tr>`,
            ),
          )
        : "<p>No evidence was supplied.</p>"
    }</div>`;
  }
  if (Array.isArray(value.artifacts) && !Array.isArray(value.events))
    return (
      next(
        Object.fromEntries(
          Object.entries(value).filter(([key]) => key !== "artifacts"),
        ),
      ) +
      table(
        "Recorded artifact identities. The original manifest remains available for verification.",
        ["Artifact", "Size (bytes)", "SHA-256 fingerprint"],
        value.artifacts.map(
          (a) =>
            `<tr><th scope="row">${file(a.path, options)}</th><td>${esc(a.bytes)}</td><td><code>${esc(a.sha256)}</code></td></tr>`,
        ),
      )
    );
  if (Array.isArray(value.records))
    return `<p>${esc(value.name ?? "Repository observations")} — ${value.records.length} observations.</p>${table(
      "File presence is inventory evidence; it does not establish application readiness.",
      ["Observation", "Location", "Recorded finding"],
      value.records
        .slice(0, 200)
        .map(
          (r) =>
            `<tr><th scope="row">${esc(r.title)}</th><td>${esc(r.locator)}</td><td>${esc(r.excerpt)}<small>${esc(r.observedAt)}</small></td></tr>`,
        ),
    )}${value.records.length > 200 ? `<p>Showing 200 of ${value.records.length} observations. The raw download contains all observations.</p>` : ""}`;
  const entries = Object.entries(value);
  if (!entries.length)
    return '<span class="readable-empty">No additional details recorded.</span>';
  const integrity = entries.filter(([key]) =>
    /^(hash|previousHash|sha256|factoryDigest|artifactDigest|sourceSha256|chainHead)$/.test(
      key,
    ),
  );
  const fields = entries.filter((entry) => !integrity.includes(entry));
  const renderFields = (items) =>
    `<dl class="readable-fields">${items.map(([key, v]) => `<dt>${esc(humanLabel(key))}</dt><dd>${["status", "result", "outcome"].includes(key) ? outcome(v) : next(v)}</dd>`).join("")}</dl>`;
  return (
    renderFields(fields) +
    (integrity.length
      ? `<details class="integrity-details"><summary>Integrity fingerprints</summary>${renderFields(integrity)}</details>`
      : "")
  );
}
