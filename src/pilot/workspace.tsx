import { renderToStaticMarkup } from "react-dom/server";
import {
  ListChecks,
  GitBranch,
  Layers,
  ShieldCheck,
  ScrollText,
  FileBox,
  CircleHelp,
  Copy,
  Download,
  ChevronLeft,
  ChevronRight,
  X,
  Menu,
  type LucideIcon,
} from "lucide-react";
import type { PilotReport } from "./report";

const icon = (Icon: LucideIcon) =>
  renderToStaticMarkup(<Icon size={17} strokeWidth={1.7} aria-hidden="true" />);
const esc = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

export function workspaceShell(report: PilotReport) {
  const items: [string, string, LucideIcon][] = [
    ["results", "Results", ListChecks],
    ["transitions", "Paths and actions", GitBranch],
    ["evidence", "Evidence", Layers],
    ["policy", "Policy", ShieldCheck],
    ["events", "Event ledger", ScrollText],
    ["limits", "Limitations", CircleHelp],
    ["artifacts", "Artifacts", FileBox],
  ];
  return `<aside class="workspace-rail" id="workspace-rail" aria-label="Workspace navigation"><a class="workspace-brand" href="/"><img src="/favicon.svg" width="28" height="28" alt="">Factory Workbench</a><div class="rail-label">Execution review</div><nav aria-label="Report sections">${items.map(([id, label, Icon]) => `<a href="#${id}" ${id === "results" ? 'aria-current="location"' : ""}>${icon(Icon)}<span>${label}</span></a>`).join("")}</nav><div class="rail-context"><span class="local-dot" aria-hidden="true"></span><strong>Local workspace</strong><span>Recorded public-repository pilot</span><span>Read-only review</span></div></aside><div class="workspace-bar"><button id="toggle-navigation" class="icon-control" aria-label="Toggle navigation" aria-controls="workspace-rail" aria-expanded="false">${icon(Menu)}</button><div class="workspace-breadcrumb"><a href="/pilot.html">Runs</a><span aria-hidden="true">/</span><strong>${esc(report.repository)}</strong></div><div class="workspace-actions"><button id="copy-revision" aria-label="Copy revision">${icon(Copy)}<span>Copy revision</span></button><a class="export-control" aria-label="Export JSON" href="report.json" download>${icon(Download)}<span>Export JSON</span></a></div></div><div id="workspace-feedback" role="status" class="workspace-feedback" hidden></div>`;
}

export function workspaceInspector() {
  return `<aside id="event-inspector" class="event-inspector" aria-label="Event inspector" hidden><div class="inspector-toolbar"><h2 id="inspector-title">Event</h2><div><button id="previous-inspected-event" class="icon-control" aria-label="Previous event">${icon(ChevronLeft)}</button><button id="next-inspected-event" class="icon-control" aria-label="Next event">${icon(ChevronRight)}</button><button id="close-inspector" class="icon-control" aria-label="Close event inspector">${icon(X)}</button></div></div><div class="inspector-body"><p id="inspector-summary"></p><dl id="inspector-fields" class="metadata"></dl><div id="inspector-details"></div><div id="inspector-evidence"></div><details class="raw-data"><summary>Developer data &middot; raw JSON</summary><pre id="inspector-payload"></pre></details><div class="inspector-actions"><button id="copy-event">${icon(Copy)}Copy event JSON</button><button id="locate-event">View in ledger</button></div></div></aside>`;
}
