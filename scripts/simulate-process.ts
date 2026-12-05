import { renderReadable, rawDisclosure } from "../public/readable.js";
import { mkdir, writeFile } from "node:fs/promises";
import { demoCorpus, demoRun, demoTime } from "../src/core/demo";
import { discover, garden } from "../src/core/discovery";
import { draftFactory, evaluate, factoryYaml } from "../src/core/factory";

const candidate = discover(demoCorpus).find((c) => c.id === "api-change")!;
const draft = draftFactory(candidate);
// This copy exists only to explain evaluation. The actual factory remains a draft.
const teachingFactory = { ...draft, status: "qualified" as const };
const blockedRun = await demoRun(teachingFactory, "missing");
const completedRun = {
  ...(await demoRun(teachingFactory, "passing")),
  attempt: 2,
};
const blocked = await evaluate(teachingFactory, blockedRun, demoTime);
const completed = await evaluate(teachingFactory, completedRun, demoTime);
if (blocked.status !== "blocked" || completed.status !== "ready-for-handoff") {
  throw new Error(
    "Simulation did not produce the expected blocked and completed decisions",
  );
}
const proposals = garden(demoCorpus);
const report = {
  mode: "simulation",
  evaluatedAt: demoTime,
  explanation:
    "Synthetic observations, qualification, check results, and human approval. The real evaluator ran; application tests, implementation, approval, merge, and deployment did not.",
  discovery: candidate,
  draft,
  teachingFactory,
  attempts: [
    { run: blockedRun, decision: blocked },
    { run: completedRun, decision: completed },
  ],
  gardener: proposals,
};
const escape = (value: unknown) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const stages = completed.stages
  .map(
    (stage, i) => `<details class="stage" ${i === 3 ? "open" : ""}>
  <summary><span class="number">${i + 1}</span><strong>${escape(stage.name)}</strong><span class="pass">PASS</span></summary>
  <p>${escape(teachingFactory.stages[i].instruction)}</p>
  ${stage.checks.map((check) => `<div class="check"><strong>${escape(check.id)}</strong><span>${escape(check.reason)}</span><small>Evidence: ${check.evidenceIds.map(escape).join(", ")}</small></div>`).join("")}
</details>`,
  )
  .join("");
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>A completed factory simulation</title>
<link rel="stylesheet" href="/product-tokens.css"><link rel="stylesheet" href="/readable.css"><style>
*{box-sizing:border-box}body{margin:0;background:#f3f6f7;color:#213e45;font:16px/1.6 'Segoe UI',Arial,sans-serif}main{max-width:1040px;margin:auto;padding:36px 24px}h1{font:600 38px/1.2 'Trebuchet MS',sans-serif;letter-spacing:-1px;margin:14px 0}h2{font-size:21px;margin:0 0 12px}h3{font-size:16px}p{margin:10px 0}a{color:#176c63}a:focus-visible,summary:focus-visible{outline:3px solid #34859c;outline-offset:4px}.eyebrow{font-size:12px;letter-spacing:2px;color:#496b6f;font-weight:700}.notice{background:#fff0cf;color:#704e10;padding:16px 20px;border-radius:8px;margin:24px 0}.panel{background:white;border:1px solid #dce5e7;border-radius:9px;padding:24px;margin:20px 0}.flow{display:flex;flex-wrap:wrap;gap:10px;margin:24px 0}.flow span{background:#e0eeeb;padding:8px 12px;border-radius:5px;font-size:13px}.columns{display:grid;grid-template-columns:1fr 1fr;gap:20px}.columns .panel{margin:0}.blocked{border-top:4px solid #a47524}.completed{border-top:4px solid #177269}.label{font-size:11px;font-weight:700;letter-spacing:1px}.pass{color:#266b58;background:#dfefea;padding:4px 9px;border-radius:4px;font-size:11px;margin-left:auto}.stage{border:1px solid #dce5e7;border-radius:6px;padding:15px;margin:12px 0}.stage summary{display:flex;align-items:center;gap:12px;cursor:pointer}.stage summary:after{content:'＋';color:#496b6f}.stage[open] summary:after{content:'−'}.stage p{font-size:14px;color:#52696e}.number{font:13px Consolas,monospace;background:#edf1f3;border-radius:5px;padding:4px 10px}.check{border-top:1px solid #dce5e7;padding:12px 0;display:grid;grid-template-columns:110px 1fr;gap:5px;font-size:13px}.check small{grid-column:2;color:#52696e;overflow-wrap:anywhere}.facts{font-size:14px}.facts li{margin:6px 0}.muted{color:#52696e;font-size:14px}.links{display:flex;flex-wrap:wrap;gap:18px;margin:20px 0}pre{background:#f3f6f7;padding:15px;overflow:auto;font:12px/1.6 Consolas,monospace}footer{font-size:12px;color:#52696e;padding:20px 0} @media(max-width:650px){main{padding:24px 16px}h1{font-size:30px}.columns{grid-template-columns:1fr}.panel{padding:18px}.check{grid-template-columns:1fr}.check small{grid-column:1}summary strong{font-size:14px}}
</style></head><body><main>
<a href="/">← Open the workbench</a><p class="eyebrow">FACTORY WORKBENCH / REPLAYABLE WALKTHROUGH</p>
<h1>From repeated work to a completed handoff.</h1><p>Follow an API-change factory through discovery, a blocked attempt, a corrected report, and a learning proposal.</p>
<div class="notice"><strong>Teaching simulation.</strong> All source observations, test results, qualification, and human approval below are synthetic. The workbench's real rules engine evaluated them. No application code was changed, no application tests were run, and nothing was merged or deployed.</div>
<div class="flow" aria-label="Process overview"><span>Discover</span>→<span>Draft</span>→<span>Simulate qualification</span>→<span>Check the fence</span>→<span>Verify</span>→<span>Handoff</span>→<span>Learn</span></div>
<section class="panel"><h2>1. Find a repeatable process</h2><p>The example collection contains <strong>${demoCorpus.records.length} observations</strong>. Discovery identifies <strong>${candidate.occurrences} distinct API-change work items</strong> across <strong>${candidate.repositories.length} repositories</strong>, supported by ${candidate.evidenceRefs.length} observations.</p><p class="muted">There is ${candidate.contradictions.length} contradictory source. It remains unresolved in the real draft. For this hypothetical walkthrough only, a separate copy is marked qualified; this does not record a real owner's approval.</p><details><summary>Inspect the candidate and its source references</summary>${renderReadable(candidate)}${rawDisclosure(candidate)}</details></section>
<section class="panel"><h2>2. Put a fence around the change</h2><ul class="facts"><li>Example repository: <strong>${escape(completedRun.repository)}</strong></li><li>Declared files: ${completedRun.changedFiles.map(escape).join(", ")}</li><li>Limits: ${draft.fence.maxFiles} changed files and ${draft.fence.maxAttempts} attempts</li><li>Evidence must match the revision and factory fingerprint, come from an eligible producer, and be at most ${draft.fence.maxEvidenceAgeHours} hours old.</li></ul><p class="muted">All ${completed.fence.length} declared-scope checks pass. A real host must derive the actual diff, authenticate producers and approvals, verify artifact bytes, and enforce permissions.</p></section>
<div class="columns"><section class="panel blocked"><p class="label">ATTEMPT 1 · BLOCKED</p><h2>A compatibility check is missing.</h2><p>The supplied report omits contract evidence. Verification stops. The owner handoff waits even though a simulated human result was supplied.</p><p><strong>The engine refuses to skip the missing gate.</strong></p></section><section class="panel completed"><p class="label">ATTEMPT 2 · READY FOR HANDOFF</p><h2>The second report is complete.</h2><p>A new synthetic evidence set includes the contract result. Both attempts remain in the trace. All ${completedRun.evidence.length} reported checks pass for the same revision and policy.</p><p><strong>Evaluation is complete. Release is a separate action.</strong></p></section></div>
<section class="panel"><h2>3. Inspect the completed stages</h2><p class="muted">Open each stage to see its purpose, required checks, and evidence references. PASS means the supplied synthetic report satisfied the evaluator.</p>${stages}</section>
<section class="panel"><h2>4. Let the gardener propose an improvement</h2><p>Historical example corrections show <strong>${proposals[0].occurrences} distinct breaking-contract mistakes</strong>. The gardener proposes a durable compatibility constraint, with a failing counterexample, a valid example, historical replay, and owner review.</p><p class="muted">This is a proposal based on historical example corrections, not a lesson proven by this successful run. It does not silently change the fence.</p></section>
<section class="panel"><h2>5. Keep the evidence and replay it</h2><div class="links"><a href="simulation-trace.json" download>Download both attempts and decision traces</a><a href="simulation-run.json" download>Download completed run</a><a href="simulation-factory.yaml" download>Download teaching factory</a></div><p>Recreate this page and all reports with:</p><pre>npm run simulate</pre><p class="muted">A fixed clock (${escape(demoTime)}) makes this demonstration reproducible. Real imported runs use current time when evaluated in the workbench.</p></section>
<footer>Factory Workbench · Simulation only · Ready for handoff does not mean deployed.</footer></main></body></html>`;
await mkdir("public", { recursive: true });
await writeFile("public/simulation.html", html);
await writeFile(
  "public/simulation-trace.json",
  JSON.stringify(report, null, 2) + "\n",
);
await writeFile(
  "public/simulation-run.json",
  JSON.stringify(completedRun, null, 2) + "\n",
);
await writeFile("public/simulation-factory.yaml", factoryYaml(teachingFactory));
process.stdout.write(
  JSON.stringify(
    {
      page: "/simulation.html",
      firstAttempt: blocked.status,
      secondAttempt: completed.status,
      stages: completed.stages.length,
      reportedChecks: completedRun.evidence.length,
      mode: "simulation",
    },
    null,
    2,
  ) + "\n",
);
