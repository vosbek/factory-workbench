# Interface review: human understanding

The audience is an application owner deciding whether a process, policy, or code change has enough evidence to proceed. The initial interface exposed data but often left the interpretation to the reader.

| Surface | Problem | Implemented change |
| --- | --- | --- |
| Process discovery | Counts and a generic diagram did not establish what repeated or where the evidence conflicted. | A source-based review identifies the grouping rule, work items, missing activities, explicit opposing statements, and inferred handoffs with supporting records. |
| Factory configuration | YAML preceded the explanation of responsibilities and gates. | The default view describes ownership, change boundaries, stop conditions, and stage-by-stage evidence. The editor is an explicit disclosure. |
| Evidence library | An excerpt and metadata did not explain the record's role in a conclusion. | Selected records show their process references, explicit contradictions in either direction, and chronological records for the same work item. |
| Policy proposals | A list of required tests could be mistaken for established evidence. | Each proposal shows its correction records, the owner's decision, the lack of a policy diff or completed validation, and requirements for adoption. |
| Run workspace | Gate states and event types required the reader to reconstruct the implication. | The selected attempt has a plain-English interpretation, recorded check counts, and a review action. Retry descriptions retain each attempt's result. Event summaries precede technical types. |
| Reference | Concept cards required the reader to infer where to start. | Task questions link to the appropriate view; definitions expand on demand. |

## Evidence boundaries

The explanations are deterministic presentations of existing records. They do not use an LLM to invent missing findings or modify policy evaluation. Group-level coverage does not establish complete work-item histories. A missing activity record does not prove the activity was skipped. Source-provided authority labels are not authenticated approvals. A contradiction is an explicit source link, not a verdict about truth. A sequence of records does not establish causality. Requirements for proposal validation are not test results.

The recorded execution artifacts and the gate implementation remain unchanged. The general explanatory views do not replace a codebase dependency model, authenticated approval workflow, or full upstream verification. Those limitations remain visible in the relevant workspaces.

## Verification

Core tests cover contradiction direction, group-versus-work-item coverage, chronology, and distinct blocked, owner-review, and passing evaluation states. Browser tests follow a conflict to its source and back to the process, inspect related history, exercise the YAML disclosure and invalid-state behavior, review proposal evidence, and compare failed and repaired attempts. Existing navigation, curation, event inspection, accessibility, and mobile tests remain in place.

History and inferred handoffs compare parsed timestamp instants rather than timestamp strings. Equivalent instants with different timezone offsets do not imply a handoff. A regression test reproduces the former incorrect ordering and checks the corrected behavior.

These checks validate the implemented flows, not comprehension by real users. A usability session should ask an engineer to identify the unresolved decision and its supporting evidence without assistance.
