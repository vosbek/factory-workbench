import { renderReadable, rawDisclosure, artifactHref } from "./readable.js";
const report = JSON.parse(document.getElementById("pilot-data").textContent);
const readableOptions = { files: new Set(report.artifacts.map((a) => a.path)) };
let cursor = Infinity,
  selected = null;
const list = document.getElementById("event-list");
const filters = ["run", "attempt", "stage", "loop"];
const attention = (e) =>
  e.type === "write.prevented" ||
  e.type === "owner.pending" ||
  e.type === "session.failed" ||
  (e.type === "command.completed" && e.details.exitCode !== 0) ||
  (e.type === "stage.exited" &&
    ["fail", "blocked"].includes(e.details.outcome));
const search = document.getElementById("event-search"),
  attentionOnly = document.getElementById("attention-only");
function reset() {
  for (const name of filters)
    document.getElementById(name + "-filter").value = "all";
  search.value = "";
  attentionOnly.checked = false;
  cursor = Infinity;
  selected = null;
}
function render() {
  const query = search.value.trim().toLowerCase();
  const events = report.events.filter(
    (e) =>
      filters.every((f) => {
        const value = document.getElementById(f + "-filter").value;
        return (
          value === "all" || String(e[f === "run" ? "runId" : f]) === value
        );
      }) &&
      (!attentionOnly.checked || attention(e)) &&
      (!query || JSON.stringify(e).toLowerCase().includes(query)),
  );
  const visible = events.slice(0, cursor);
  list.replaceChildren();
  for (const event of visible) {
    const row = document.createElement("tr");
    row.className =
      "event" +
      (attention(event) ? " attention" : "") +
      (event.sequence === selected ? " selected-event" : "");
    row.id = "event-" + event.sequence;
    const sequence = document.createElement("td");
    const inspectButton = document.createElement("button");
    inspectButton.className = "text-button";
    inspectButton.dataset.inspectSequence = String(event.sequence);
    inspectButton.textContent = String(event.sequence).padStart(3, "0");
    inspectButton.setAttribute("aria-label", `Inspect event ${event.sequence}`);
    inspectButton.addEventListener("click", () =>
      inspectEvent(event.sequence, inspectButton),
    );
    sequence.append(inspectButton);
    const when = document.createElement("td"),
      time = document.createElement("time"),
      elapsed = document.createElement("small");
    time.dateTime = event.timestamp;
    time.textContent = event.timestamp.slice(11, 23);
    time.title = event.timestamp;
    elapsed.textContent = `+${((Date.parse(event.timestamp) - Date.parse(report.startedAt)) / 1000).toFixed(3)} s`;
    when.append(time, elapsed);
    const run = document.createElement("td");
    run.textContent = `${event.runId} / ${event.attempt}`;
    const location = document.createElement("td");
    location.textContent = `${event.loop} / ${event.stage}`;
    const payload = document.createElement("td"),
      details = document.createElement("details"),
      summary = document.createElement("summary"),
      type = document.createElement("strong"),
      description = document.createElement("span");
    type.textContent = event.type;
    description.textContent = event.summary;
    summary.append(type, description);
    const readable = document.createElement("div");
    readable.className = "event-details";
    readable.innerHTML =
      renderReadable(event.details, readableOptions) + rawDisclosure(event);
    details.open = event.sequence === selected;
    details.append(summary, readable);
    payload.append(details);
    row.append(sequence, when, run, location, payload);
    list.append(row);
  }
  if (!visible.length) {
    const row = document.createElement("tr");
    row.className = "empty";
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.textContent = "No events match these filters.";
    row.append(cell);
    list.append(row);
  }
  document.getElementById("event-count").textContent =
    `${visible.length} / ${events.length} matching events (${report.events.length} total)`;
}
for (const name of filters)
  document.getElementById(name + "-filter").addEventListener("change", () => {
    cursor = Infinity;
    selected = null;
    render();
  });
search.addEventListener("input", () => {
  cursor = Infinity;
  selected = null;
  render();
});
attentionOnly.addEventListener("change", () => {
  cursor = Infinity;
  selected = null;
  render();
});
document.getElementById("reset-filters").addEventListener("click", () => {
  reset();
  render();
});
document.getElementById("next-event").addEventListener("click", () => {
  cursor = cursor === Infinity ? 1 : cursor + 1;
  render();
});
document.getElementById("show-all").addEventListener("click", () => {
  cursor = Infinity;
  render();
});
for (const button of document.querySelectorAll("[data-run]"))
  button.addEventListener("click", () => {
    reset();
    document.getElementById("run-filter").value = button.dataset.run;
    document.getElementById("attempt-filter").value = button.dataset.attempt;
    render();
    document.getElementById("events").scrollIntoView();
    document.getElementById("run-filter").focus({ preventScroll: true });
  });
const inspector = document.getElementById("event-inspector");
let inspectorOrigin = null;
let feedbackTimer;
function feedback(message) {
  const element = document.getElementById("workspace-feedback");
  clearTimeout(feedbackTimer);
  element.textContent = message;
  element.hidden = false;
  feedbackTimer = setTimeout(() => {
    element.hidden = true;
  }, 3000);
}
async function copyText(value, message) {
  try {
    await navigator.clipboard.writeText(value);
    feedback(message);
  } catch {
    feedback("Copy unavailable. Select the text and copy it manually.");
  }
}
function closeInspector(restoreFocus = true) {
  inspector.hidden = true;
  document.body.classList.remove("inspector-open");
  if (restoreFocus) {
    if (inspectorOrigin?.isConnected && inspectorOrigin.getClientRects().length)
      inspectorOrigin.focus({ preventScroll: true });
    else if (inspectorOrigin?.closest("svg"))
      document
        .getElementById("transition-select")
        .focus({ preventScroll: true });
    else
      document
        .querySelector(`[data-inspect-sequence="${selected}"]`)
        ?.focus({ preventScroll: true });
  }
}
function inspectEvent(sequence, origin) {
  const event = report.events.find((e) => e.sequence === sequence);
  if (!event) return;
  if (origin) inspectorOrigin = origin;
  selected = sequence;
  render();
  document.getElementById("inspector-title").textContent = `Event #${sequence}`;
  document.getElementById("inspector-summary").textContent = event.summary;
  document.getElementById("inspector-payload").textContent = JSON.stringify(
    event,
    null,
    2,
  );
  document.getElementById("inspector-details").innerHTML = renderReadable(
    event.details,
    readableOptions,
  );
  const fields = document.getElementById("inspector-fields");
  fields.replaceChildren();
  const values = [
    ["Run", event.runId],
    ["Attempt", event.attempt],
    ["Loop", event.loop],
    ["Stage", event.stage],
    ["Type", event.type],
    ["Recorded", event.timestamp],
  ];
  for (const [label, value] of values) {
    const dt = document.createElement("dt"),
      dd = document.createElement("dd");
    dt.textContent = label;
    dd.textContent = String(value);
    fields.append(dt, dd);
  }
  const evidence = document.getElementById("inspector-evidence");
  evidence.replaceChildren();
  const paths = new Set();
  for (const path of [event.details.path, event.details.artifact])
    if (report.artifacts.some((a) => a.path === path)) paths.add(path);
  const run = report.runs.find((r) => r.id === event.runId);
  const completedChecks = (run?.checks ?? []).filter(
    (c) =>
      c.attempt === event.attempt &&
      ((event.stage === "verify" && c.kind === "behavior") ||
        (event.stage === "implement" && c.kind === "static")) &&
      report.events.some(
        (e) =>
          e.type === "command.completed" &&
          e.details.path === c.artifact &&
          e.sequence <= sequence,
      ),
  );
  for (const check of completedChecks) paths.add(check.artifact);
  if (paths.size) {
    const title = document.createElement("h3");
    title.textContent = "Recorded artifacts";
    evidence.append(title);
    const list = document.createElement("ul");
    for (const path of paths) {
      const li = document.createElement("li"),
        a = document.createElement("a");
      a.href = artifactHref(path);
      a.textContent = path;
      li.append(a);
      list.append(li);
    }
    evidence.append(list);
  }
  for (const check of completedChecks) {
    for (const test of (check.tests ?? []).filter((t) => !t.passed)) {
      const heading = document.createElement("h3"),
        pre = document.createElement("pre");
      heading.textContent = test.name;
      pre.textContent = test.error ?? "No assertion message recorded.";
      evidence.append(heading, pre);
    }
  }
  document.getElementById("previous-inspected-event").disabled =
    sequence === report.events[0].sequence;
  document.getElementById("next-inspected-event").disabled =
    sequence === report.events.at(-1).sequence;
  inspector.hidden = false;
  document.body.classList.add("inspector-open");
  if (origin)
    document.getElementById("close-inspector").focus({ preventScroll: true });
}
document
  .getElementById("copy-revision")
  .addEventListener("click", () =>
    copyText(report.commit, "Source revision copied."),
  );
document
  .getElementById("copy-event")
  .addEventListener("click", () =>
    copyText(
      document.getElementById("inspector-payload").textContent,
      "Event JSON copied.",
    ),
  );
document
  .getElementById("close-inspector")
  .addEventListener("click", () => closeInspector());
document
  .getElementById("previous-inspected-event")
  .addEventListener("click", () => inspectEvent(selected - 1));
document
  .getElementById("next-inspected-event")
  .addEventListener("click", () => inspectEvent(selected + 1));
document.getElementById("locate-event").addEventListener("click", () => {
  const sequence = selected;
  reset();
  selected = sequence;
  render();
  closeInspector(false);
  const row = document.getElementById("event-" + sequence);
  row.scrollIntoView({ block: "center" });
  row.querySelector("summary").focus({ preventScroll: true });
});
for (const button of document.querySelectorAll("[data-event]"))
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    reset();
    inspectEvent(Number(button.dataset.event), button);
  });
const rail = document.getElementById("workspace-rail");
const toggle = document.getElementById("toggle-navigation");
const narrow = window.matchMedia("(max-width:760px)");
function navigationOpen(open) {
  document.body.classList.toggle("navigation-open", open);
  toggle.setAttribute("aria-expanded", String(open));
  rail.inert = narrow.matches && !open;
}
toggle.addEventListener("click", () =>
  navigationOpen(!document.body.classList.contains("navigation-open")),
);
narrow.addEventListener("change", () => navigationOpen(false));
navigationOpen(false);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !inspector.hidden) {
    event.preventDefault();
    closeInspector();
  } else if (
    event.key === "Escape" &&
    document.body.classList.contains("navigation-open")
  ) {
    navigationOpen(false);
    toggle.focus();
  }
});
const sectionLinks = [...document.querySelectorAll(".workspace-rail nav a")];
function activeSection(id) {
  for (const link of sectionLinks) {
    if (link.hash === "#" + id) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
function navigateSection(target, record = true) {
  closeInspector(false);
  navigationOpen(false);
  target.scrollIntoView();
  activeSection(target.id);
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  if (record)
    history.pushState(
      null,
      "",
      location.pathname + location.search + "#" + target.id,
    );
}
// Keep section navigation on this document while the base URL resolves evidence files.
document.addEventListener("click", (event) => {
  const anchor = event.target.closest('a[href^="#"]');
  if (!anchor) return;
  const target = document.getElementById(anchor.getAttribute("href").slice(1));
  if (target) {
    event.preventDefault();
    navigateSection(target);
  }
});
window.addEventListener("popstate", () => {
  const target = document.getElementById(location.hash.slice(1));
  if (target) navigateSection(target, false);
  else window.scrollTo(0, 0);
});
let scrollPending = false;
window.addEventListener(
  "scroll",
  () => {
    if (scrollPending) return;
    scrollPending = true;
    requestAnimationFrame(() => {
      scrollPending = false;
      let current = "results";
      for (const link of sectionLinks) {
        const section = document.getElementById(link.hash.slice(1));
        if (section.getBoundingClientRect().top <= 150) current = section.id;
      }
      activeSection(current);
    });
  },
  { passive: true },
);
const stateSelect = document.getElementById("transition-select");
if (stateSelect)
  stateSelect.addEventListener("change", () => {
    for (const panel of document.querySelectorAll(".transition-snapshot"))
      panel.hidden = panel.id !== "snapshot-" + stateSelect.value;
  });
render();
