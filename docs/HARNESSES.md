# One factory, several harnesses

The factory YAML is this project's format. It is not a native Warp blueprint, Claude plugin manifest, or Devin workflow. The deterministic core is shared by the browser, CLI, and MCP server. Keep policy and source evidence under version control.

## Coding-agent execution

Codex CLI now has a real proposal adapter, separate from the MCP tools used by an external harness. `factory run` coordinates a bounded task, validates and applies proposed replacements, runs controller-owned verification in Podman, and stops for owner review. See [actual CLI execution](CLI-EXECUTION.md). Claude Code, OpenCode and Copilot execution adapters remain future work. Their integration notes below describe skills/MCP consumption, not tested autonomous execution.

## Portable CLI

Install Node 22.12+ and run `npm ci` in this checkout. From this directory:

```powershell
npm run factory -- help
npm run factory -- discover examples/corpus.json
npm run factory -- evaluate examples/teaching-qualified.yaml examples/run.json 2026-12-04T15:00:00Z
```

The last command intentionally exits **2**: the example is missing contract evidence. Exit 0 means a successful command; exit 1 means invalid input. Evaluation success means ready for handoff, never merged or deployed. For machine-readable stdout, use `node --import tsx src/cli.ts ...`, or `npm run --silent factory -- ...`.

From another working directory, use absolute paths to Node's loader and the CLI entrypoint, as shown in the bundled skill. No global CLI installation is required.

## MCP

Copy the server entry from [mcp.example.json](../adapters/mcp.example.json) into your harness configuration and replace both absolute paths. Run the server using Node, not `npm run mcp`: npm's banner can pollute JSON-RPC stdout. The server exposes four tools and does not read arbitrary filesystem paths or call external APIs.

The SDK contract test starts the actual server, performs initialization, lists tools, discovers candidates, drafts a factory, and checks error behavior. Native commercial harness sessions have not been exercised here.

## Claude Code

Load the local plugin directory using `claude --plugin-dir C:/devl/workspace/factories/plugin`. Its conventional `.claude-plugin/plugin.json` manifest and `skills/factory/SKILL.md` provide the factory skill. Configure MCP separately if desired. Install dependencies in the workbench checkout first; the skill uses its CLI.

Claude Code's [plugin manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference) describes the component layout. This project does not register execution hooks or auto-approve tools.

## GitHub Copilot

Copy `plugin/skills/factory/` into the target repository's `.github/skills/factory/` or `.agents/skills/factory/`. Adapt its workbench path for the developer or agent environment. The CLI works from the terminal; MCP can be configured through the client when available.

The official [Copilot CLI skill guide](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills) lists the supported skill locations. A skill is procedural context, not a permission boundary. Use required CI checks and branch protections for enforcement.

## Devin

Make this checkout and Node dependencies available in the Devin environment. Provide the bundled skill as task instructions or repository knowledge and use the CLI. Devin also documents [custom MCP servers and STDIO transport](https://docs.devin.ai/work-with-devin/mcp); configure the same server entry using paths that exist inside that environment.

Do not paste this machine's Windows paths into a remote Linux Devin workspace. Use that workspace's paths. A dedicated Devin plugin marketplace package is not implemented or verified.

## Host responsibilities

| Concern | Workbench | Host / CI |
|---|---|---|
| Schema and required-check evaluation | Implemented | Reject invalid results |
| Revision and factory digest binding | Checked against declarations | Derive revision and policy from trusted sources |
| Artifact digest | Required metadata | Read artifact bytes and recompute digest |
| Producer / reviewer | Checked against declared allowlist | Authenticate identity and roles |
| Scope | Checks declared repository and paths | Derive complete diff, prevent filesystem/network escape |
| Budgets | Checks declared attempt count | Maintain authoritative run and resource counters |
| Approvals | Checks reported human result | Protect policy, authenticate approvals, enforce branch rules |
| Retry history | Each input is an independent snapshot | Archive all attempts; do not discard failures |

This boundary is deliberate. A local process receiving user-editable JSON cannot establish remote identity or constrain another process merely by returning `blocked`.
