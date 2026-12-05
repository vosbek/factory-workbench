# ADR-001: A portable intelligence workbench with a deterministic core

Status: Accepted for the local foundation; enterprise runtime design remains proposed.
Date: 2026-12-04
Deciders: Initial implementation based on the user's preference for speed, simplicity, quality, and harness portability.

## Context

The target is a factory that helps build application-specific factories across 27+ repositories. It needs to understand team handoffs, architecture, intent, repeated work, rules, and verification. Research conclusions must remain distinguishable from approved policy. Teams need to inspect and learn from every result.

## Decision

Use a single TypeScript codebase, strict Zod contracts, YAML recipes, React for the local workbench, a CLI for the broadest compatibility, and an optional MCP server. Pure functions produce discovery results and evaluate declared evidence. There is no external database, model call, job queue, or service account in this first slice.

```mermaid
flowchart TD
  Sources[GitHub / Jira / Figma / Glean / repository files] --> Collection[Scoped exports and local inventory]
  Collection --> Corpus[Normalized observations with provenance]
  Corpus --> Discovery[Candidate loops, gaps, inferred handoffs]
  Corpus --> Assessment[Evidence coverage by repository]
  Discovery --> Draft[Draft YAML from reusable components]
  Draft --> Qualification[Team validation and protected policy review]
  Qualification --> Host[Engineering harness / CI]
  Host --> Evidence[Revision-bound verification reports]
  Evidence --> Evaluator[Deterministic fence and gate evaluator]
  Evaluator --> Handoff[Decision trace and owner handoff]
  Corpus --> Gardener[Correction clustering]
  Gardener --> Proposal[Proposed structural improvement]
  Proposal --> Qualification
  Discovery --> Map[Archviz handoff map]
  Corpus --> UI[Visible workbench and teaching guide]
  Evaluator --> UI
```

Collection here means normalized JSON imports, GitHub PR export normalization, and bounded local metadata scanning. Live connector synchronization, AST analysis, historical process mining, and an execution scheduler are future work.

## Alternatives

| Option | Benefit | Cost |
|---|---|---|
| TypeScript core + local browser + CLI | One implementation for UI and harnesses, low setup cost | No multiuser authority or durable server ledger |
| Python / FastAPI + PostgreSQL + separate UI | Mature analysis ecosystem and central persistence | More infrastructure and duplicated interface boundaries before the data model is validated |
| Extend one harness's native workflow runtime | Fastest execution integration with that host | Couples knowledge and control to one vendor |
| Adopt Archviz as the entire application | Reuses architecture visualization | Factory qualification and evidence semantics still require a separate domain |

The shared conversation's proposed Python, Angular, queue, and database stack is a useful enterprise option, not a requirement. The user explicitly prioritized the fastest competent implementation and broad harness compatibility. Introduce a service only once shared authority and collection scale require it.

## Determinism and limits

- Classification is explicit (`intent`); the engine does not silently make semantic claims from titles. Discovery sorts records, groups stable work-item IDs, and counts distinct occurrences.
- Handoffs use timestamps and ownership changes. Equal-time events do not imply direction. Chronology does not prove causality. Cross-source work IDs need explicit linking before import.
- Activity coverage measures whether six activity kinds were observed anywhere in a candidate; it is not per-item completion, reliability, or a readiness score.
- v1 workflows are ordered stage sequences. Missing or failed evidence blocks advancement; later stages wait. `maxAttempts` supports bounded external retry but there is no durable retry scheduler or branching expression language.
- Factories are hashed canonically. Evidence is bound to policy, revision, producer, and time. Failed and stale records fail closed; fresh passing records cannot silently hide a supplied failing record.
- Status annotations and evidence identities are not authenticated. Protected repository policy, signed CI attestations, real diffs, and host enforcement are prerequisites for autonomous operation.
- The gardener proposes changes. It cannot edit an authoritative fence or qualify its own proposal.
- No arbitrary shell commands are accepted from YAML or imported text.

## Visibility model

Every candidate exposes observations, inferred handoffs, contradictions, and gaps. The YAML editor shows the same stages used by evaluation. The gate laboratory explains individual decisions and exports a trace. Simulations explicitly say that results are invented. The field guide teaches the differences between observation, qualification, verification, and validation.

## Consequences

The local tool is easy to run and inspect. It can be consumed without adopting MCP. Its data contracts can survive a later server migration. Multiuser authorization, protected approvals, incremental synchronization, source ACLs, durable event history, retention, and execution isolation still need a real control plane.

The first production pilot should be one bounded change class across two or three related repositories, evaluated with historical examples and a domain owner before expanding to the whole estate.
