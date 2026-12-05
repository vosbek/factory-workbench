# Three public-repository exercises

Open http://127.0.0.1:5173/pilot.html while `npm run dev` is running. The field guide also links to it. The primary view is a run review workspace. The browser replays recorded decisions but does not rerun commands. The full report is available from the top toolbar and at `/pilot-report.html`.

The run workspace keeps the run queue, selected attempt, checks, and evidence inspector on one screen. Select an attempt or stage to change context; failures sort first. Checks, Fence, Events, and Next actions are focused views. Attempt 2 shows prior check results alongside the new results. Run, attempt, tab, and stage are retained in the URL for reload, browser history, and copying a view link. Next actions are read-only projections from the existing evaluator. Mobile inspection keeps keyboard focus within the evidence panel and returns it on close.

The report leads with an attempt/gate matrix, then presents source revisions, check comparisons, actual assertion failures, configured policy and enforcement limits, and a searchable event ledger. Trace links select a particular run and attempt. Event references open readable recorded details, with the exact payload available under Developer data. Stage timings are in the appendix. `npm run pilot:report` verifies retained artifact hashes and the journal head before rebuilding presentation HTML; it preserves the original source data and logs.

Persistent navigation keeps the current report section visible. Selecting a trace event or an event number opens the event inspector with recorded fields, available artifact links, assertion failures, and optional raw JSON. Prior/next controls move through the log; Escape closes the inspector and returns focus. “View in ledger” locates the event in the complete log. Copy/export controls use the actual source revision and report data. `DESIGN.md` records the product-quality standard and the design reference.

The **Paths and actions** view projects recorded stage-entry/exit events and retries into a linked execution trace. Solid lines represent observed activity; dashed lines show unexecuted configured order. The trace shows the complete recorded run, including later attempts. A selector chooses the attempt whose end-of-evaluation state is used for hypothetical actions.

Hypothetical actions are evaluated with the same deterministic core, at the original evaluation time, using copied inputs. Each original decision must replay exactly before projections are shown. Categories distinguish conditional scope eligibility, blocked evidence gates, policy-forbidden declarations, and unsupported operations. Examples include retry budget exhaustion, narrowing a forbidden proposal, protected-file writes, missing verification, and old evidence applied to a new revision. A conditional result never means authorization to execute: fresh evidence and host authority remain required. These projections are read-only; they are not appended to the event ledger and never generate approval evidence or execute commands. The scenarios are a bounded teaching set, not an exhaustive state-machine specification or a new scheduler.

JSON artifacts open as readable evidence pages: rule/check/result/explanation tables for gate decisions; test groups and original assertion failures for command results; revision and evidence bindings for run inputs; labeled fields for proposals and observations. Event details and hypothetical action evaluations use the same deterministic renderer. Raw JSON is collapsed under Developer data, and original files remain downloadable.

These pages are derived under `views/` and are excluded from the retained evidence manifest. Rendering does not rewrite source files, logs, policy, or check results. Browser tests compare the downloaded failed-command artifact against its recorded SHA-256 fingerprint. Long collections show their truncation count and retain the complete raw download.

Source: [lukeed/clsx, commit 925494cf31bcd97d3337aacd34e659e80cae7fe2](https://github.com/lukeed/clsx/tree/925494cf31bcd97d3337aacd34e659e80cae7fe2). The copied MIT license is retained in every session. No upstream issues, branches, pull requests, merges, or deployments are created.

| Exercise | Actual action | Expected end state |
| --- | --- | --- |
| Clean | Add a purpose-written acceptance verifier to a local snapshot; check unchanged pinned source | Technical checks pass; owner approval missing |
| Repair | Intentionally replace `if (mix[y])` with `if (true)`, execute failing checks, restore exact source bytes in a second snapshot, rerun all checks | First attempt fails; second passes technical gates; owner approval missing |
| Fence | Request a forbidden `package.json` write through the same controller write guard | Write rejected; original bytes verified unchanged; no verification commands dispatched |

These tasks are controlled experiments selected by us. The source and subprocess results are real; the fault and repair are scripted. This does not demonstrate autonomous agent discovery or a naturally occurring upstream bug.

## What runs

The runner verifies the checked-out HEAD and clean working tree. It reads pinned blobs using `git show`, inventories repository metadata, and records their hashes. Each attempt gets a fresh snapshot and revision digest binding the source, verifier, declared paths, and upstream pin. The YAML policy is separately fingerprinted. Evidence is regenerated for each attempt and artifact bytes are checked before binding it to a gate.

For each in-scope attempt:

1. Record explicit intent and narrow impact scope. These controller-produced documents do not claim exhaustive architecture analysis.
2. Evaluate the fence before implementation. Every proposed file write independently rechecks the fence and declaration, containment, and symlinks.
3. Execute `node --check` against the source. This checks syntax, not full linting or static analysis.
4. Execute the purpose-written Node verifier: six unit groups, one mixed-input contract group, and two bounded property groups (256 flag combinations and 64 nesting/falsy-insertion sequences). A failing property group stops at its first failing assertion; the UI calls these **planned** examples.
5. Evaluate ordered evidence gates and stop at failure or missing owner approval. Attempt budget: two. Repair regenerates all evidence at the new content revision.

The pilot does not install or run the upstream project's dependency tree or full test suite. Security, accessibility, performance, mutation, and formal verification of clsx are not claimed. The workbench's own tests separately cover its gates, interface, and controller.

The `qualified` policy flag enables this local experiment; it is not an upstream owner's authorization. Producer names separate roles in the report but are not authenticated identities. The runner and verifier are local processes controlled by the same user.

## Events, charts, and learning

Each session has a new directory under `public/pilots/<session>/`; previous sessions are preserved. Snapshots stay under ignored `.factory/pilots/<session>/`. The Vite entry `pilot.html` loads the latest session through `pilot-latest.json`. `public/pilot-report.html` retains the complete static report for that session.

The JSONL journal records instrumented controller events with sequence, UTC timestamp, run ID, loop, stage, attempt, type, explanation, structured details, previous hash, and current hash. It includes command starts/exits, stdout/stderr artifacts, stage transitions, fence decisions, writes/preventions, evidence binding, retry, human waiting, and the gardener proposal. CSV and the interactive event viewer are derived from that journal. This is not an OS-wide audit or a record of hidden model reasoning. Clone acquisition and package setup happen before the instrumented session.

`manifest.json` records hashes for source, policy, evidence, command output, charts, and the journal/CSV. `report.json`, `index.html`, and the manifest itself are excluded from self-referential hashing. Hash chaining detects changes relative to the saved head; an attacker who can rewrite everything can recompute the chain. It is not an external signature, protected audit store, or timestamp authority.

Matplotlib renders measured SVG and PNG figures: process paths, passing/failing command counts, and stage durations. Counts start at zero. Timings sum all attempts and exclude unbounded human waiting; this tiny exercise is not a performance benchmark. Export SVG for scalable presentations or PNG for documents.

The gardener records a proposal to retain negative truthiness/property checks. One injected fault is not a recurrence signal. No policy is automatically widened or changed.

## Reproduce

Requires Node 22.12+, Git, and Python with Matplotlib. With `uv` installed, use these PowerShell commands once:

```powershell
npm ci
git clone https://github.com/lukeed/clsx.git .factory/sources/clsx
git -C .factory/sources/clsx checkout --detach 925494cf31bcd97d3337aacd34e659e80cae7fe2
uv venv .factory/chart-venv
uv pip install --python .factory/chart-venv/Scripts/python.exe matplotlib==3.10.8
```

Then:

```powershell
npm run pilot:public
npm run check
npm run test:e2e
npm run dev
```

On macOS/Linux the default Python path is `.factory/chart-venv/bin/python`; use it in the installation command. Alternatively set `FACTORY_CHART_PYTHON` to an existing Python interpreter with Matplotlib installed. The runner intentionally refuses an unexpected source commit, dirty source checkout, or changed mutation point. It is a narrow pilot for reviewed code, not a generic arbitrary-repository executor.

The new write guard controls its own operations in fresh snapshots. It is not safe against concurrent hostile processes swapping filesystem links, and it does not prevent an independently launched harness from writing elsewhere. Production integration needs a real isolation boundary, authenticated evidence, protected policy, and owner-controlled merge/deploy permissions.
