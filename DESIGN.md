# Factory Workbench product design

The user’s standard is a professional engineering product that an organization would pay for. Maintain that standard across the workbench, reports, traces, plugins, and teaching material.

Audience: experienced application owners and engineering leads reviewing changes, evidence, and execution authority. The interface must help them reconstruct an execution, inspect a failure, understand limits, and decide what further evidence is needed.

## Required direction

- Product workspace, with consistent navigation, source/run context, useful controls, and event inspection that preserves workflow context.
- Compact tables and executable-data-derived traces. Clear readable typography, disciplined spacing, semantic status colors, and complete interaction states.
- No marketing slogans, hero sections, decorative statistic tiles, generic card grids, fabricated KPIs, fake controls, or decorative AI imagery inside evidence reports.
- Name screens after their contents or task: Process discovery, Factory configuration, Evidence library, Policy proposals. Use concrete verbs for actions: Create factory draft, View source evidence, Export observations. Avoid motivational headings, rhetorical slogans, and claims about trust or confidence. Keep explanations that support a specific decision; remove decorative copy rather than replacing it with another tagline.
- Keep observed execution, hypothetical action evaluations, missing evidence, policy prohibitions, and unsupported capabilities distinct.
- Do not represent local producer labels, policy flags, or UI polish as authenticated authority or production readiness.
- Images may establish a visual direction or explain a concept. Execution diagrams, measurements, decisions, and evidence must come from recorded data.
- Render structured data as human-readable fields, decisions, tables, and evidence views by default. Raw JSON is optional developer access or an explicit download, never the primary review experience. Preserve the original records unchanged.

## Implementation

Shared tokens live in `public/product-tokens.css`. Use slate/white work surfaces, dark blue-gray text, blue interaction states, green success, amber pending, and red failure. Use system UI typography and a consistent monospace face for identifiers. Favor structural dividers over container decoration. Provide keyboard focus, useful empty states, clipboard feedback, responsive navigation, and reduced-motion support.

The execution report uses persistent section navigation and an event inspector. Links into raw records remain available. Original reports and evidence are preserved; presentation-only rebuilds verify retained hashes.

## Design references

`docs/design/workspace-reference.png` was produced with the built-in image-generation tool. It is a visual reference only: illustrative text, dates, identifiers, and examples in the bitmap are not data. The exact prompt is in `docs/design/image-prompt.md`.

The UI/UX Pro Max developer-tool match informed density and navigation. Its generic landing-page recommendation was rejected because it did not fit this product. Stitch was attempted but unavailable due to missing authentication. No ElementAI integration was found in the available plugin search.

## Review criteria

Inspect desktop and mobile screenshots, event-inspector behavior, keyboard close/focus return, deep-link navigation and browser back, actual downloads/copy feedback, and accessibility. Keep every visible action functional. Run the relevant browser checks and project validation before delivery.

## Run review workspace

The primary execution surface is `/pilot.html`: run queue at left, attempt and stage selection in the center, persistent evidence/context inspector at right. It answers where work stopped, why, which evidence supports the decision, and what the policy permits next. Failures sort before passing checks. Tabs scope the task instead of scrolling through report sections. Retain the full report at `/pilot-report.html` for comprehensive review.

The signature interaction is the selectable attempt/stage lane: retry history stays visible while checks and events narrow to the selected stage. Use the existing slate/white/blue token palette and UI/monospace type roles. Selected rows, semantic state colors, compact controls, and URL-backed selection carry information. No new decorative imagery or generated evidence.

## Human curation

Rules must explain why an owner would select them, not just whether an attempt passed. Keep configured settings, general design guidance, generator heuristics, observed results, and human rationale visibly distinct. Never infer the original author's reasoning from a passing result. Show missing rationale plainly. A curator needs the concrete risk, enforcement mechanism, cost, supporting evidence, and questions to resolve before changing a rule.

The guardrail view uses a rule index and a readable decision record, with a native selector on mobile. Curation drafts are separate from the policy and bound to its exact fingerprint. Local draft saving must never imply authenticated approval or change enforcement.

## Human understanding

Each operational screen should lead with the decision facing its user, the relevant recorded facts, and the uncertainty that remains. Follow with evidence and an action that opens the supporting material or the next review step. A renamed heading is not sufficient if people still have to reconstruct the meaning from raw fields.

- Discovery: explain the grouping, show actual work items, distinguish activity coverage from complete histories, and present conflicting statements together. Inferred handoffs must link to their supporting records.
- Configuration: show responsibilities, required evidence, progression, and stop conditions before the YAML editor. Invalid configuration must remove the stale overview.
- Evidence: show how a record is used, explicit contradictions in either direction, and related records for the same work item. Sequence is not proof of causality.
- Proposals: show the reported failure and source records before validation requirements. A requirement is not a completed check; grouped failures do not establish root cause.
- Runs: interpret the selected attempt, not the eventual run outcome. Preserve failed attempts when later attempts pass. Keep recorded actions, hypothetical options, and approval separate.
- Reference: organize guidance around tasks, with definitions available on demand.

Avoid adding a repeated explanation to every panel. Use progressive disclosure for technical details and source lists. Validate comprehension paths in browser tests and inspect desktop and mobile layouts; passing accessibility checks alone does not establish usability.
