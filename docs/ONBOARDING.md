# From 27 repositories to one qualified factory

## First local walkthrough

1. Run `npm ci`, then `npm run dev`. Open the displayed local URL.
2. In **Discover the work**, inspect the API change candidate. It deliberately includes a contradiction. Open the ecosystem assessment: unknown means absent evidence, not a failed team.
3. Draft the factory, inspect its stages and fence, and validate the YAML.
4. In the gate laboratory, compare missing evidence, stale revision, out-of-scope change, and all-passing reported results. Inspect and export the decision trace. These are simulations.
5. Open the gardener and follow a recurring correction to its source. Read the proposed qualification steps.
6. Export the bundle. It includes YAML, observations, assessments, candidate loops, proposals, an Archviz map, and a portable skill. Browser export is a JSON file map; the CLI writes the files to a new directory.

Browser imports replace the active collection and persist in local browser storage. YAML edits are session-only; download or export before closing. Imports contain potentially private data: keep them on the intended machine and use the appropriate collection scope. There are no live external requests from the application.

## Collect real observations

Use `examples/corpus.json` as the contract. Every observation has an ID, source, locator, revision, timestamp, repository, owner/team, globally stable work-item ID, activity, intent, authority annotation, excerpt, tags, and contradiction references.

```powershell
node --import tsx src/cli.ts scan ../your-repository > inventory.json
node --import tsx src/cli.ts github-import pull-requests.json your-org/your-repository your-team > changes.json
node --import tsx src/cli.ts merge inventory.json changes.json > combined.json
node --import tsx src/cli.ts discover combined.json
```

Use UTF-8 for redirected JSON. On Windows PowerShell 5, prefer piping to `Set-Content -Encoding utf8`; the importer accepts a UTF-8 BOM. Modern PowerShell uses UTF-8 by default.

`github-import` expects an array of GitHub REST pull-request objects with `number`, `title`, `html_url`, `updated_at`, `head.sha`, optional `body`, and `labels`. A label such as `factory:api-change` establishes explicit classification. Unclassified PRs remain unknown. PR `updated_at` is only an implementation observation; it does not reconstruct review chronology.

`scan` hashes selected metadata files, skips symlinks and common dependency/build directories, limits depth to 8 and visits to 20,000 entries, and skips files larger than 500 KB. It records file presence, not full source contents. It is not an AST scanner or readiness evaluator. Repositories sharing the same directory name need explicit canonical IDs before cross-estate merging.

`merge` deduplicates identical observations and rejects conflicting IDs. It does not silently choose a newer revision or expand authority. If any input is a demo, the merged output stays marked demo.

## Source-specific mapping

| Source | Collect first | Normalize to observations | Important limits |
|---|---|---|---|
| GitHub | PRs, review events, checks, changed paths, reverts | Work intent, implementation/review/verification/correction events | Native PR JSON importer only; other objects need normalization |
| Jira | Work items and changelog, linked PRs, acceptance criteria | Intake and handoff observations | Do not infer chronology from current status alone |
| Figma | File/version/node links, component decisions, accepted designs | Design evidence tied to a version | A frame is not an approved product decision by itself |
| Glean / SharePoint | Cited policy/ADR passages with document version and owner | Decision or constraint observations | Search ranking does not establish authority; preserve source ACLs in a future service |
| Local repos / Archviz | Manifests, owners, workflows; architecture scan citations | Inventory and impact evidence | File presence and inferred edges require validation |

For manually normalized exports, set `mode: imported`. Use activity `correction` and a `failure:category` tag for gardener clustering. Stable work-item IDs must unify explicitly linked observations; the tool does not guess whether a PR and Jira issue refer to the same work.

## A staged research pilot

| Stage | Deliverable | Acceptance evidence |
|---|---|---|
| Scope | Manifest of the 27+ repositories, applications, owners, sources, and access | Team confirms scope; missing repositories remain visible |
| Sample | Small linked corpus from one application and change class | Each record has a resolvable source and stable revision; collection failures are logged |
| Discover | Candidate process, handoffs, variants, exceptions, and contradictions | Engineers recognize actual workflow; disagreements are recorded |
| Qualify | Reviewed factory YAML, acceptance scenarios, checks, and fence | Positive/negative fixtures; held-out historical replay; product and engineering validation |
| Shadow | Observe proposed decisions without granting write/merge autonomy | Compare decisions to real outcomes; measure false blocks and missed issues |
| Bounded operation | One enforced workflow in one harness | Trusted CI results, protected policies, resource limits, rollback and human escalation |
| Expand | Additional teams, repositories, and workflows | Evidence shows the existing scope is stable; new scope is separately qualified |

Measure discovery precision against a labeled sample, evidence resolution rate, unobserved scope, false blocks, escaped failures, correction recurrence, review effort, cycle time, and recovery time. Establish a baseline before claiming improvement. PR count alone is not an outcome metric.

## Next production increments

1. Define the repository/application manifest and a canonical identity/linking model.
2. Implement paginated, resumable read-only GitHub collection with an installation-scoped GitHub App. Add Jira, Figma, and Glean through approved enterprise APIs or existing harness tools.
3. Store raw snapshots separately from curated observations; retain collection errors, source ACLs, timestamps, provenance, and deletion rules.
4. Add deterministic analyzers (Archviz, language-native tooling, schemas, tests) before semantic synthesis. Store model-generated interpretations as inferred claims with citations and contradiction review.
5. Introduce a shared service and protected policy store for authenticated approvals, signed evidence, run history, and concurrency.
6. Integrate one host's enforcement hooks and required CI checks. Test denied actions against the real sandbox and repository, not just the JSON evaluator.

The current foundation deliberately makes these limits visible. It is ready for local exploration and contract validation, not unattended enterprise execution.
