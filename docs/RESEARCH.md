# Research and design rationale

Reviewed 2026-12-04. This document separates source claims, our design choices, and work not yet implemented. The supplied shared conversation was recovered through a browser after the text fetch returned only a landing page. Its captured text is in [research/shared-conversation.txt](research/shared-conversation.txt).

## What the references contribute

| Reference | Relevant finding | Decision here |
|---|---|---|
| [Your shared conversation](https://chatgpt.com/share/6b13428c-de04-83ea-b143-3a6dbc193568) | Proposes an intelligence engine that mines an application estate into evidence-backed factory assets; distinguishes observation from approval | Start with discovery, qualification, and portable assets before execution orchestration |
| [Warp blueprints](https://docs.warp.dev/factories/blueprints/) | Separates stages, workers, transitions, and human gates. Notes that workflow instructions do not enforce repository permissions | Reuse components in YAML; evaluate gates in code; keep execution permissions with the host |
| [Ben Holmes's supplied workflow post](https://x.com/BHolmesDev/status/2128230520068915221) | Direct X access failed. Search surfaced a mirrored copy describing configurable stages and selective review | Treat this as corroborating context only; use Warp's primary documentation for implementation decisions |
| [Lauren Tan's AI Engineer talk](https://www.youtube.com/watch?v=O_zcc6Xl12g) | Publisher description emphasizes architecture, static checks, runtime verification, and formal methods | Invest in executable constraints and evidence; do not use reported PR volumes as a quality benchmark |
| [pstack](https://github.com/cursor/plugins/tree/main/pstack) | README describes reusable procedures, structural prevention of repeated corrections, verification, and harness adaptation | Use an explicit gardener proposal process; keep the plugin small and verification focused |
| [Verification skill example](https://github.com/poteto/verification-skill-example) | README calls the example fictional, with feature-level verification and an omitted driver | Adopt the feature-map shape; do not claim its commands or app are available |
| [Archviz / DevXP Landscape](https://github.com/vosbek/archviz) | README describes source-linked architecture and workflow views; local schema supports inferred relations, owners, and verification notes | Export an inferred handoff map in its format, without duplicating the renderer |

The pstack reference is `cursor/plugins/pstack`; the initially guessed `poteto/pstack` URL was unavailable. No third-party source code was copied into the core. Archviz's local schema was read to implement an interoperable export. Its README claims and test count were not independently audited.

## Why Archviz helps

Archviz can answer where a change travels through the system. The workbench asks how people perform that change, what constraints apply, and what evidence justifies handoff. Those views should be connected but should not collapse into one kind of graph.

The implemented export creates team resources and handoff relations, preserving evidence IDs and marking chronology-based relations as inferred. The deeper future integration is to link each factory stage and verification obligation to Archviz's actual application/resource IDs and revision-bound source citations. A successful schema validation is not proof of semantic correctness or a complete UI integration.

## Generic components and application-specific recipes

The initial component vocabulary is capture intent, analyze impact, implement, verify, and human review. A recipe names the owner, instruction, required evidence, repositories, paths, and budgets. The same components can form API changes, UI changes, business-rule changes, and dependency upgrades.

The v1 YAML uses an ordered sequence. Conditional transitions, nested workflows, parallel workers, approvals with authenticated identity, scheduled loops, and recovery checkpoints should be added only after concrete process examples justify them. YAML is configuration, not a shell execution language.

## Discovery is more than repository indexing

The initial implementation groups records already classified with engineering intent. It does **not** claim autonomous discovery from arbitrary code and tickets. Production discovery needs evidence from both successful and failed work, explicit entity resolution, completeness accounting, and a human-validated taxonomy.

Recommended mining sequence:

1. **Inventory and ownership:** known repositories, applications, teams, dependencies, environments, and access boundaries.
2. **Work and handoffs:** link Jira items, PRs, review events, design revisions, CI runs, and releases using explicit IDs. Preserve event time separately from ingestion time in the production model.
3. **Decisions and disagreements:** authoritative ADRs and policies, contradictory implementations, temporary exceptions, and responsible owners.
4. **Verification and failures:** test commands, feature journeys, contracts, invariants, flaky checks, reverts, and recurring corrections.
5. **Candidate synthesis:** infer a trigger, preconditions, steps, inputs/outputs, handoffs, exceptions, verification, and stop conditions. Label semantic inference and its supporting/contradicting evidence.
6. **Qualification:** replay on a held-out set, validate intent with product and engineering owners, and review the proposed policy.

## Verification portfolio

| Method | Useful for | What it does not establish |
|---|---|---|
| Strict schemas and types | Structural validity and known states | Business truth or permissions |
| Architecture / dependency rules | Enforcing layer boundaries | Correct runtime behavior |
| Unit and regression checks | Known examples and previous defects | Unexplored behaviors |
| Property-based checks | Invariants over generated inputs | All possible states |
| Contract tests | Provider/consumer compatibility | Full deployed journey correctness |
| Integration and fault injection | Real dependencies, retry and failure paths | All production conditions |
| Browser / accessibility / visual checks | User outcomes, interaction, layout | Product desirability or complete accessibility |
| Mutation testing | Whether tests notice introduced faults | Absence of unmodeled faults |
| Bounded state enumeration | Gate ordering across a finite model | Unbounded concurrency proof |
| TLA+ / Quint / Lean | Critical formalized properties | Correct specification or implementation/model correspondence |
| Independent review and product validation | Intent, missing scenarios, judgment | Deterministic enforcement |

The application can require evidence kinds from this portfolio. It does not implement every testing framework. This project's own suite exercises its schemas, gate logic, generated inputs, finite stage-state combinations, CLI, MCP transport, browser flows, and accessibility. Formal proof and target-application checks remain separate work.

## Open questions for the first real estate

- Which repositories compose the first application journey? Which are shared libraries or infrastructure?
- Which change class is frequent, bounded, reversible, and observable enough for a pilot?
- Who can authorize the engineering pattern, product intent, and expansion of autonomy?
- Which event identifiers reliably link tickets, designs, changes, and incidents?
- Which sources are authoritative when code, SharePoint policy, and practice disagree?
- Which CI runners can provide trusted provenance, complete diffs, artifact hashes, and historical results?
- What source access and retention rules must propagate into collected evidence?

These questions are an onboarding research agenda, not blockers to using the local workbench.
