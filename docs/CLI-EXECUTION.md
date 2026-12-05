# Actual coding CLI execution

The workbench can now delegate a narrow change to **Codex CLI**, apply the proposed files through its own controller, and independently verify the resulting checkout. This is an implementation path, not a simulated agent response. The first registered recipe changes pinned `lukeed/clsx` so inherited enumerable object keys are excluded.

Open [the coding CLI run](http://127.0.0.1:5173/pilot.html?source=agent). The sidebar switches between these runs and the earlier scripted pilot. The inspector exposes the baseline, proposal, actual Git diff, CLI transcript, and container isolation record. The UI reviews recorded runs; execution starts through the CLI below.

## Run it

Requires Node 22.12+, Git, authenticated Codex CLI, and a working Podman engine with a Node image. The exercised host used Windows, Codex 0.157.0 and Podman 5.8.1. Native execution on other hosts is not yet verified.

```powershell
npm ci
codex login status
podman machine start  # Only if your existing Podman machine is stopped.
podman pull docker.io/library/node:22-slim
# If the reviewed source checkout is not already present:
git clone https://github.com/lukeed/clsx.git .factory/sources/clsx
git -C .factory/sources/clsx checkout --detach 925494cf31bcd97d3337aacd34e659e80cae7fe2
npm run factory -- run examples/clsx-own-keys.task.json --publish
npm run dev
```

The controller resolves the image to its local immutable ID before execution and records that ID. It never pulls an image implicitly during verification. The output includes the session directory and review URL. Without `--publish`, records remain under ignored `.factory/harness-runs/`; publishing here means copying local evidence to the app's static asset directory, not deploying anything or writing upstream.

Exit 0 means technical checks passed and owner review remains pending. Exit 2 means stopped, blocked or exhausted; exit 130 means cancellation. Ctrl+C cancels active work. Failed startup records remain in their session directory; they do not replace the latest inspectable run.

## Execution contract

1. Parse the strict task schema, require the reviewed source commit and a clean source checkout, then create a separate clone without a push remote.
2. Run the new acceptance checks against unchanged source. Preserve the baseline results. An already satisfied contract stops without requesting an unnecessary change.
3. Copy the baseline, or last rejected candidate, into a fresh attempt directory. Give Codex the task, allowed file contents and hashes, and prior verifier failures.
4. Invoke `codex exec` with structured output, ephemeral mode, ignored user configuration/rules, read-only sandbox, no approval escalation, and disabled shell, browser, app, and multi-agent features. Authentication still belongs to the installed CLI; provider traffic is required.
5. Require a valid file-replacement proposal. Validate every path, base hash, duplicate, file size, and no-op before the first write. The registered recipe permits only `src/index.js`; no deletion or new file is supported. Check the entire working tree, including ignored files, and Git metadata for direct agent edits. Reject links and special files.
6. Apply accepted replacements. Record the complete inventory, actual diff, candidate content revision and retained files.
7. Run the controller-owned verifier in separate Podman containers. Mount candidate and verifier read-only, disable networking, use an unprivileged UID, drop capabilities, disable privilege escalation, and bound memory, CPU, processes, output and wall time. Use a retained verifier copy with a checked SHA-256 fingerprint. The candidate is also evaluated in a separate JavaScript VM context without module imports; the container is the security boundary.
8. Validate the test output's names, kinds, planned example counts, totals and exit code. Bind evidence to the actual candidate revision and factory digest, then run the existing ordered gate evaluator.
9. A valid failing verification result triggers a fresh attempt with its actual failures, within the attempt budget. Invalid proposals, launch failures, timeouts, malformed verification reports, direct edits and cancellation stop immediately. No automatic policy widening occurs.
10. Technical success stops at missing human evidence. Nothing authenticates an owner, merges a change, or deploys it.

The process supervisor uses argument arrays rather than a shell, bounds output, and kills the process tree on timeout/cancellation. Podman also enforces a 25-second container lifetime independently of the CLI process. Container cleanup removes the invocation's UUID-named container, because killing a container client alone is insufficient.

## Recorded evidence and results

Each session retains task and policy, source inventory, baseline, prompts, proposed files, provider stdout/stderr and exit status, diffs, independently executed checks, evaluated gates, and a hash-linked event journal. Native JSONL provider events are imported after process exit with `capturedAfterProcessExit: true`; journal timestamps describe ingestion, not invented provider event times. Baseline events use attempt 0. Failed and successful verification attempts remain separate.

The live acceptance recipe has 12 behavioral check groups plus a Node syntax check. It includes existing API behavior, own-key behavior, null-prototype objects, a shadowed `hasOwnProperty` key, and bounded property groups with planned counts of 256, 64 and 256 examples. The unchanged source failed two new groups; Codex-generated changes passed the behavioral groups and syntax check. These are purpose-written acceptance checks, not the upstream full suite.

The live runs completed in one agent invocation each. The **agent-failure → retry → pass** branch and exhausted-budget branch are exercised with deterministic test adapters and real local verification against controlled fixtures. Those tests are not described as live model retries. The integration suite also tests forbidden/stale proposals, direct edits, Git metadata tampering, ignored files, links, output limits, timeouts, cancellation and verifier report inconsistencies.

## Boundaries

- One live provider adapter and one reviewed recipe are implemented. Claude Code, OpenCode and Copilot execution adapters are not implemented; their future adapters can implement `HarnessAdapter.propose` without changing the acceptance controller.
- Codex produces a structured proposal. The controller owns filesystem writes. This first adapter deliberately does not give the coding CLI a free-form autonomous shell workflow.
- The local native Codex sandbox denied writes in our probe but allowed a connection to a listening localhost TCP socket. It was rejected as the verification boundary. Podman's read-only mounts and network-none environment passed the subsequent write/interface probes. Probes are not exhaustive sandbox proofs. Codex documents its [permission profiles and enforcement scope](https://learn.chatgpt.com/docs/permissions).
- Container image, verifier, controller and host are trusted. Local hash manifests detect changes relative to their saved head; they are not signed remote attestations. The baseline source and exact verifier are retained for review.
- A fresh process tree and container isolate this recipe; this is not yet a production scheduler, credential broker, multi-tenant service or universal repository executor. There is no dollar/token budget enforcement. Wall-time, attempt and output limits are enforced.
- This path does not install project dependencies or execute repository-defined scripts/hooks. Additional repositories and test strategies require reviewed verifier recipes. This is intentionally explicit rather than a claim that an arbitrary repository is safe to execute.
