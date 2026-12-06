# Guardrail curation

Open **Fence → Guardrail rationale** in the [recorded Codex run](http://127.0.0.1:5173/pilot.html?source=agent&tab=fence), or draft a factory in the discovery workbench. Select a rule to read its current setting, the risk it addresses, its enforcement mechanism, its cost, and the questions an owner should answer before changing it.

## What the explanation means

| Information | Basis | What it does not establish |
| --- | --- | --- |
| Current setting | Parsed policy | Whether the setting is appropriate |
| Template recommendation | Exact equality with the current deterministic draft generator for the selected discovery candidate | Historical author intent, permission, or application-specific calibration |
| Design guidance | Maintained explanation of evaluator semantics | A recorded justification for selecting this rule |
| Attempt decision and evidence | Selected recorded evaluation and run, matched to the policy fingerprint | That passing the rule makes it a good rule |
| Local curation draft | Human-entered recommendation, sources, tradeoffs, name, and timestamp | Authenticated identity, verified sources, approval, or changed enforcement |

Existing execution policies do not contain per-rule selection rationales. Their view says **Selection rationale not recorded**. Discovery references are not silently promoted to justifications. Generated drafts identify shared starter defaults and the work-type heuristic behind required checks; changing the policy removes the exact-template attribution.

For example, a retry ceiling can prevent ineffective autonomous repair from continuing indefinitely. That explains the purpose of a ceiling, but not why a particular application should allow two attempts. The curator should inspect failure causes and improvement between attempts, consider cost and recoverability, and specify when a person must intervene.

## Record a recommendation

1. Select a rule and inspect its current setting and any recorded attempt evidence.
2. Choose **Record a curation draft**. Recommend keeping, changing, removing, or investigating the rule.
3. State why the recommendation fits this application, identify supporting evidence or evidence still needed, and record the cost and accepted uncertainty. A change recommendation also requires a proposed change.
4. Save before switching rules. **Download saved review** exports a readable Markdown decision record for owner review.

Storage is local to this browser and origin, keyed by exact factory SHA-256 fingerprint and rule ID. It is not a shared review database or an audit history; another save replaces that rule's local draft. Changed policies get separate drafts. Corrupt, oversized, or mismatched records are rejected. Browser storage failures are reported and leave form entries available. Clear-browser-data operations can remove drafts, so export records you need to retain.

The workflow does not edit policy YAML, qualify a factory, approve a gardener proposal, authorize a run, or fabricate human gate evidence. Applying a proposal remains a separate policy change and qualification process. Changes to gate behavior require positive, negative, and adversarial tests under the working agreements.

## Implementation and verification

`src/core/guardrails.ts` provides deterministic explanations, template attribution, strict draft validation, policy/rule binding, and Markdown export. `src/guardrail-review.tsx` is shared by the designer and run workspace. The original factory schema, evaluator, and retained execution artifacts are unchanged.

Tests cover dynamic policy values, every supported check kind, exact-template attribution, invalid and mismatched drafts, inert user content, policy and outcome invariance, browser persistence, downloads, mobile layout, and automated accessibility. The screenshot fixtures show test-authored curation content; they are interface examples, not owner approvals.
