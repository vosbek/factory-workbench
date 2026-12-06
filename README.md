# Factory Workbench

A local intelligence and design workbench for building repeatable engineering factories. Discover candidate work loops, inspect team handoffs and evidence gaps, compose YAML recipes, evaluate their fences, and turn recurring corrections into proposed improvements.

![Factory Workbench](docs/workbench-desktop.png)

## Run

Requires Node 22.12 or later.

```powershell
npm ci
npm run dev
```

Open the URL Vite prints (normally `http://127.0.0.1:5173`). The example contains **67 synthetic observations across 6 of 27 planned repositories**, four candidate processes, and two gardener proposals. These are teaching data, not findings about your organization.

## What works

- Local workbench with discovery, repository evidence assessment, editable YAML, inspectable stages, gate simulations, source browsing, and a teaching guide.
- Strict normalized imports for observations from GitHub, Jira, Figma, Glean / SharePoint, repositories, or manual research. A native GitHub PR JSON importer and bounded read-only metadata scanner.
- Deterministic recurrence counts, chronology-based handoff hypotheses, contradictions, and missing-evidence reports.
- Ordered factory stages assembled from reusable components. Exact policy/revision binding, path/repository limits, attempt budgets, evidence freshness, producer allowlists, and reviewer separation.
- Human-readable guardrail rationale in the designer and run workspace: risks, mechanisms, costs, source fields, and questions before changing a rule. Record and export a local curation draft bound to the policy version. [Curation workflow and limits](docs/GUARDRAIL-CURATION.md).
- Gardener proposals with positive/negative examples and historical replay as qualification requirements.
- CLI, tested MCP stdio server, Claude Code plugin skill, and documented Copilot/Devin setup.
- Exportable factory bundles and an Archviz-compatible inferred handoff map.
- Actual Codex CLI execution for a reviewed public-repository change, with controller-applied proposals, isolated container verification, bounded retries, and retained evidence. [Run instructions and boundaries](docs/CLI-EXECUTION.md).
- A public-repository pilot with real subprocess checks, a bounded scripted repair, a guarded write, a durable stage/loop event log, and downloadable charts.

## Actual coding CLI run

Open [the Codex run](http://127.0.0.1:5173/pilot.html?source=agent) to inspect the baseline, agent proposal, diff and independently verified checks. Launch a new run with `npm run factory -- run examples/clsx-own-keys.task.json --publish`. Codex login and a working Podman engine with the Node verifier image are required; see [setup](docs/CLI-EXECUTION.md).

## Public-repository run workspace

Open [the run workspace](http://127.0.0.1:5173/pilot.html) with the dev server running. It uses pinned `lukeed/clsx` source: a clean verification, an intentionally injected defect followed by a scripted repair, and an out-of-scope write prevented by the controller. Both technically passing runs still await owner review. Select a run and attempt, inspect stage gates, compare check results across retries, and review assertions in a persistent evidence inspector. Checks, Fence, Events, and Next actions expose the recorded state and policy consequences. The full report remains available from the toolbar. The event ledger supports text search, run/attempt/loop/stage filters, and a failures-and-stops view. Use `npm run pilot:report` to regenerate the HTML without rerunning or modifying recorded evidence.

The report and figures are retained in `public/pilots/`. [Reproduction steps and limits](docs/PUBLIC-PILOT.md) explain `npm run pilot:public`, the exact checks, and the difference between this controller's write guard and an operating-system sandbox.

## Try the CLI

For a complete teaching walkthrough, run `npm run simulate` and open
`http://127.0.0.1:5173/simulation.html` while the dev server is running. It preserves
a blocked attempt and a second, complete synthetic evidence report, with downloadable
decision traces. Qualification and check results are simulated; no application changes
or deployments occur.

```powershell
npm run factory -- discover examples/corpus.json
npm run factory -- assess examples/corpus.json
npm run factory -- validate examples/factory.yaml
npm run factory -- evaluate examples/teaching-qualified.yaml examples/run.json 2026-12-04T15:00:00Z
npm run factory -- export examples/corpus.json examples/factory.yaml .factory/my-factory
```

The evaluation intentionally exits **2 (blocked)** because the sample is missing contract evidence. The example date keeps replay deterministic. The export refuses to overwrite existing files.

For integrations, use `node --import tsx src/cli.ts ...` for JSON-only stdout. MCP configuration is in [adapters/mcp.example.json](adapters/mcp.example.json); replace local paths before use.

## Verify

```powershell
npm run check
npm run test:coverage
npx playwright install chromium
npm run test:e2e
npm run test:mutation
```

Tests cover strict schemas, negative/adversarial gates, generated properties, all 32 stage-level pass/fail combinations in the sample workflow, deterministic replay, real CLI and MCP transport, browser workflows, mobile layout, and automated accessibility. See [verification notes](docs/VERIFICATION.md) for results and limits.

## Scope and trust

This is a working **local foundation**. Live enterprise synchronization, autonomous semantic mining, a durable execution scheduler, signed evidence, and authenticated approvals are not implemented. The new `factory run` path invokes Codex CLI for the registered clsx recipe; other execution adapters are not implemented. The browser laboratory simulates results; it does not run application tests. Gate evaluation checks supplied declarations, so the harness must authenticate producers, verify artifacts and diffs, enforce permissions, and protect policy. No command merges or deploys.

The YAML format belongs to this project. Harness portability means a shared CLI/data contract and optional MCP interface, not automatic compatibility with every native plugin or workflow format.

## Read next

- [Onboarding and the 27-repository research pilot](docs/ONBOARDING.md)
- [Harness installation and enforcement boundaries](docs/HARNESSES.md)
- [Architecture and decision record](docs/ARCHITECTURE.md)
- [Interface decisions and evidence boundaries](docs/UNDERSTANDING-REVIEW.md)
- [Research, sources, and Archviz integration](docs/RESEARCH.md)

```text
src/core/       schemas, discovery, factory gates, imports, exports
src/main.tsx    visible workbench and teaching flows
src/cli.ts      portable JSON-oriented command interface
src/mcp.ts      optional MCP stdio tools
src/scan.ts     bounded repository metadata inventory
plugin/        local Claude plugin and portable factory skill
adapters/      harness configuration example
examples/      synthetic corpus, draft YAML, and blocked run
schemas/       generated JSON schemas
tests/         core, transport, and browser verification
docs/          research, architecture, onboarding, and evidence
```
