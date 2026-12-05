import { digest, evaluate, type Evaluation } from "../core/factory";
import { RunSchema, type Factory, type Run } from "../core/schema";
import type { PilotReport } from "./report";
import { renderReadable, rawDisclosure } from "../../public/readable.js";

export interface ActionProjection {
  id: string;
  action: string;
  status: "conditional" | "blocked" | "denied" | "unsupported";
  reason: string;
  enforcement: string;
  evaluation?: Evaluation;
  proposed: {
    attempt: number;
    changedFiles: string[];
    revision: string;
    evidenceCount: number;
  } | null;
}
export interface TransitionSnapshot {
  key: string;
  runId: string;
  attempt: number;
  revision: string;
  at: string;
  state: string;
  actions: ActionProjection[];
}

// Read-only explanations at the recorded time. No commands, writes, approval generation,
// or modifications to the original evidence. Scope eligibility is not execution authority.
export async function buildTransitions(
  factory: Factory,
  report: PilotReport,
  inputs: Run[],
): Promise<TransitionSnapshot[]> {
  const snapshots: TransitionSnapshot[] = [];
  for (const run of report.runs)
    for (const [index, recorded] of run.evaluations.entries()) {
      const input = inputs.find((i) => i.id === recorded.runId);
      if (!input)
        throw new Error(`Missing recorded run input: ${recorded.runId}`);
      const original = RunSchema.parse(structuredClone(input));
      const current = await evaluate(factory, original, recorded.evaluatedAt);
      if ((await digest(current)) !== (await digest(recorded)))
        throw new Error(
          `Recorded evaluation differs from replay: ${recorded.runId}`,
        );
      const snapshot: TransitionSnapshot = {
        key: `${run.id}-${index + 1}`,
        runId: run.id,
        attempt: original.attempt,
        revision: original.revision,
        at: recorded.evaluatedAt,
        state: "",
        actions: [],
      };
      const denied = current.fence.filter((d) => d.status === "blocked");
      const stop = current.stages.find((s) => s.status === "blocked");
      const human =
        stop &&
        factory.stages.find((s) => s.id === stop.id)?.checks.includes("human");
      snapshot.state = denied.length
        ? "Scope rejected"
        : human
          ? "Awaiting human evidence"
          : stop
            ? `Blocked at ${stop.id}`
            : "All reported gates satisfied";
      async function project(
        id: string,
        action: string,
        candidate: Run,
        scopeOnly = false,
      ) {
        const evaluation = await evaluate(
          factory,
          candidate,
          recorded.evaluatedAt,
        );
        const fence = evaluation.fence.filter((d) => d.status === "blocked");
        const stage = evaluation.stages.find((s) => s.status === "blocked");
        const checks =
          stage?.checks.filter((c) => c.status === "blocked") ?? [];
        const status: ActionProjection["status"] = fence.length
          ? "denied"
          : scopeOnly
            ? "conditional"
            : evaluation.status === "blocked"
              ? "blocked"
              : "conditional";
        const reason = fence.length
          ? fence.map((d) => `${d.id}: ${d.reason}`).join(" ")
          : scopeOnly
            ? "Scope passes the fence. Fresh intent, impact, implementation, verification, and human evidence are still required."
            : checks.length
              ? `${stage!.id}: ${[...new Set(checks.map((c) => c.reason))].join(" ")}`
              : "All reported gates pass; host authentication and authorization are still required.";
        snapshot.actions.push({
          id,
          action,
          status,
          reason,
          evaluation,
          enforcement: scopeOnly
            ? "Fence checked by evaluator and by controlled writes; no action dispatched."
            : "Ordered evidence evaluator; producer identity and permissions require the host.",
          proposed: {
            attempt: candidate.attempt,
            changedFiles: candidate.changedFiles,
            revision: candidate.revision,
            evidenceCount: candidate.evidence.length,
          },
        });
      }
      const newRevision = await digest({
        base: original.revision,
        purpose: "hypothetical next revision",
      });
      await project(
        "accept",
        "Accept the current attempt",
        structuredClone(original),
      );
      await project(
        "retry",
        "Start a fresh attempt with the same file scope",
        {
          ...structuredClone(original),
          attempt: original.attempt + 1,
          revision: newRevision,
          evidence: [],
        },
        true,
      );
      if (denied.some((d) => d.id === "paths"))
        await project(
          "rescope",
          "Start a fresh attempt restricted to src/index.js",
          {
            ...structuredClone(original),
            attempt: original.attempt + 1,
            changedFiles: ["src/index.js"],
            revision: newRevision,
            evidence: [],
          },
          true,
        );
      await project(
        "protected-write",
        "Write package.json",
        { ...structuredClone(original), changedFiles: ["package.json"] },
        true,
      );
      const verifyStages = new Set(
        factory.stages.filter((s) => s.component === "verify").map((s) => s.id),
      );
      await project(
        "skip-verify",
        "Complete handoff without verification evidence",
        {
          ...structuredClone(original),
          evidence: original.evidence.filter((e) => !verifyStages.has(e.stage)),
        },
      );
      await project(
        "stale-evidence",
        "Change revision while retaining the old evidence",
        { ...structuredClone(original), revision: newRevision },
      );
      snapshot.actions.push({
        id: "release",
        action: "Merge or deploy",
        status: "unsupported",
        reason:
          "This pilot exposes no merge or deployment operation. A passing evaluation does not grant either permission.",
        enforcement:
          "No runner capability; not an OS-level guarantee against another process.",
        proposed: null,
      });
      snapshots.push(snapshot);
    }
  return snapshots;
}

export function renderTransitions(
  report: PilotReport,
  factory: Factory,
  snapshots: TransitionSnapshot[],
): string {
  const esc = (value: unknown) =>
    String(value).replace(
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
  const initial =
    snapshots.find((s) => s.runId === "repair" && s.attempt === 1)?.key ??
    snapshots[0]?.key;
  function trace(snapshot: TransitionSnapshot) {
    const attempts = snapshots.filter((s) => s.runId === snapshot.runId);
    const x = (index: number) => 155 + index * 165;
    const height = 120 + (attempts.length - 1) * 110;
    let content = `<title>Recorded execution path for ${esc(snapshot.runId)}</title><desc>Solid lines join stages actually entered. Dashed lines show configured order only. Nodes link to the recorded event. A retry returns to intake with fresh evidence.</desc>`;
    content += factory.stages
      .map(
        (s, i) =>
          `<text x="${x(i)}" y="24" text-anchor="middle">${esc(s.id)}</text>`,
      )
      .join("");
    const trails = attempts.map((s) =>
      factory.stages.map((stage) => ({
        stage,
        enter: report.events.find(
          (e) =>
            e.runId === s.runId &&
            e.attempt === s.attempt &&
            e.stage === stage.id &&
            e.type === "stage.entered",
        ),
        exit: report.events.find(
          (e) =>
            e.runId === s.runId &&
            e.attempt === s.attempt &&
            e.stage === stage.id &&
            e.type === "stage.exited",
        ),
      })),
    );
    attempts.forEach((s, row) => {
      const y = 65 + row * 110,
        trail = trails[row];
      content += `<text x="0" y="${y + 4}" class="${s.key === snapshot.key ? "active-trace" : ""}">Attempt ${s.attempt}${s.key === snapshot.key ? " *" : ""}</text><path d="M ${x(0)} ${y} H ${x(factory.stages.length - 1)}" class="configured-path"/>`;
      trail.forEach((node, i) => {
        const outcome = String(
          node.exit?.details.outcome ??
            (node.enter ? "entered" : "not entered"),
        );
        const event = node.exit ?? node.enter;
        if (i && node.enter && trail[i - 1].enter)
          content += `<path d="M ${x(i - 1)} ${y} H ${x(i)}" class="observed-path"/>`;
        const dot = `<circle cx="${x(i)}" cy="${y}" r="5" class="trace-node ${!node.enter ? "unvisited" : outcome === "fail" || outcome === "blocked" ? "stopped" : outcome === "awaiting-owner" ? "pending" : "visited"}"/><text x="${x(i)}" y="${y + 25}" text-anchor="middle">${esc(outcome)}</text>`;
        content += event
          ? `<a href="#events" data-event="${event.sequence}" aria-label="${esc(s.runId)} attempt ${s.attempt} ${esc(node.stage.id)} ${esc(outcome)}, event ${event.sequence}">${dot}<text x="${x(i)}" y="${y + 42}" text-anchor="middle" class="trace-ref">#${event.sequence}</text></a>`
          : dot;
      });
      const retry =
        attempts[row + 1] &&
        report.events.find(
          (e) =>
            e.runId === s.runId &&
            e.attempt === attempts[row + 1].attempt &&
            e.type === "repair.started",
        );
      if (retry) {
        const last = trail.map((t) => !!t.enter).lastIndexOf(true);
        content += `<a href="#events" data-event="${retry.sequence}" aria-label="Recorded retry event ${retry.sequence}"><path d="M ${x(last)} ${y + 47} V ${y + 64} H ${x(0)} V ${y + 100}" class="retry-path"/><path d="M ${x(0) - 4} ${y + 95} L ${x(0)} ${y + 102} L ${x(0) + 4} ${y + 95}" class="retry-path"/><text x="${x(1)}" y="${y + 82}">retry #${retry.sequence}: fresh evidence</text></a>`;
      }
    });
    return `<div class="table-wrap"><svg class="execution-trace" viewBox="0 0 900 ${height}" role="group" aria-label="Recorded execution path for ${esc(snapshot.runId)}">${content}</svg></div>`;
  }
  const labels = {
    conditional: "Conditional",
    blocked: "Blocked",
    denied: "Forbidden",
    unsupported: "Unsupported",
  };
  return `<section id="transitions"><h2>Execution paths and permitted actions</h2><p>Select an attempt to inspect what happened and evaluate possible next actions under its recorded policy. This is a read-only explanation at the recorded time; it does not execute actions or grant permission.</p><label for="transition-select">Recorded state</label> <select id="transition-select">${snapshots.map((s) => `<option value="${esc(s.key)}" ${s.key === initial ? "selected" : ""}>${esc(s.runId)} / attempt ${s.attempt} — ${esc(s.state)}</option>`).join("")}</select>${snapshots.map((s) => `<div class="transition-snapshot" id="snapshot-${esc(s.key)}" ${s.key === initial ? "" : "hidden"}><h3>Recorded execution: ${esc(s.runId)}</h3>${trace(s)}<p class="note">The trace includes all recorded attempts, including later retries. Solid: observed stage entry. Dashed: configured order, not execution. * Selected attempt. Select a node or retry arrow to inspect its event. Stage activity and gate acceptance are distinct: a recorded stage can still lack accepted evidence.</p><p><strong>State at ${esc(s.at)}:</strong> ${esc(s.state)}. Content revision <code>${esc(s.revision)}</code>.</p><h3>Possible actions from this snapshot</h3><p class="note">Conditional = scope or evidence requirements still apply. Blocked = required evidence is missing, failed, or invalid. Forbidden = the current policy rejects the declaration. Unsupported = this runner has no such operation. These are hypothetical evaluations, not recorded events.</p><div class="table-wrap"><table class="action-table"><thead><tr><th scope="col">Proposed action</th><th scope="col">Disposition</th><th scope="col">Reason and enforcement</th></tr></thead><tbody>${s.actions.map((a) => `<tr data-action="${a.id}"><th scope="row">${esc(a.action)}</th><td><span class="action-status ${a.status}">${labels[a.status]}</span></td><td>${esc(a.reason)}<details><summary>Evaluation details</summary><p>${esc(a.enforcement)}</p>${renderReadable({ hypothetical: true, evaluatedAt: s.at, proposed: a.proposed, evaluation: a.evaluation ?? null }, { files: new Set(report.artifacts.map((file) => file.path)) })}${rawDisclosure({ hypothetical: true, evaluatedAt: s.at, proposed: a.proposed, evaluation: a.evaluation ?? null })}</details></td></tr>`).join("")}</tbody></table></div></div>`).join("")}<p class="note">The action list covers selected scenarios for this pilot; it is not an exhaustive capability model. Policy changes require a separately reviewed policy and fresh evidence. No exceptions are granted by this view.</p></section>`;
}
