import { describe, it, expect } from "vitest";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  symlink,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { scanRepository } from "../src/scan";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { demoCorpus, demoTime } from "../src/core/demo";

const exec = promisify(execFile);
const cli = (...args: string[]) =>
  exec(process.execPath, ["--import", "tsx", "src/cli.ts", ...args], {
    cwd: resolve("."),
    maxBuffer: 2_000_000,
  });
describe("real adapters", () => {
  it("scans only metadata without running package scripts or leaking file contents", async () => {
    const folder = await mkdtemp(join(tmpdir(), "factory-scan-"));
    try {
      await writeFile(
        join(folder, "package.json"),
        '{"scripts":{"test":"do-not-run"},"secret":"PRIVATE"}',
      );
      await mkdir(join(folder, "node_modules"));
      await writeFile(join(folder, "node_modules", "README.md"), "ignored");
      await writeFile(join(folder, ".env"), "TOKEN=private");
      await writeFile(join(folder, "README.md"), "Private details");
      const corpus = await scanRepository(folder, demoTime);
      expect(corpus.records).toHaveLength(2);
      expect(JSON.stringify(corpus)).not.toContain("PRIVATE");
      expect(corpus.records.every((r) => r.activity === "inventory")).toBe(
        true,
      );
      expect(corpus.records.every((r) => r.revision.length === 64)).toBe(true);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
  it("does not follow symbolic links outside the selected repository", async () => {
    const root = await mkdtemp(join(tmpdir(), "factory-links-"));
    try {
      await mkdir(join(root, "repo"));
      await mkdir(join(root, "outside"));
      await writeFile(join(root, "outside", "README.md"), "secret");
      await symlink(
        join(root, "outside"),
        join(root, "repo", "external"),
        "junction",
      );
      expect(
        (await scanRepository(join(root, "repo"), demoTime)).records,
      ).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it("CLI writes a draft, rejects blocked runs, and exports without overwriting", async () => {
    const folder = await mkdtemp(join(tmpdir(), "factory-cli-"));
    try {
      await cli("demo", folder);
      expect(
        JSON.parse((await cli("validate", join(folder, "factory.yaml"))).stdout)
          .status,
      ).toBe("draft");
      await expect(
        cli(
          "evaluate",
          join(folder, "teaching-qualified.yaml"),
          join(folder, "run.json"),
          demoTime,
        ),
      ).rejects.toMatchObject({ code: 2 });
      expect(
        JSON.parse((await cli("discover", join(folder, "corpus.json"))).stdout),
      ).toHaveLength(4);
      await cli(
        "export",
        join(folder, "corpus.json"),
        join(folder, "factory.yaml"),
        join(folder, "bundle"),
      );
      expect(
        await readFile(join(folder, "bundle", "AGENTS.md"), "utf8"),
      ).toContain("draft");
      await expect(
        cli(
          "export",
          join(folder, "corpus.json"),
          join(folder, "factory.yaml"),
          join(folder, "bundle"),
        ),
      ).rejects.toMatchObject({ code: 1 });
      await expect(
        cli("validate", join(folder, "missing")),
      ).rejects.toMatchObject({ code: 1 });
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }, 20000);
  it("MCP handshake, discovery, schema validation, and errors work over stdio", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", resolve("src/mcp.ts")],
      stderr: "pipe",
    });
    const client = new Client({ name: "contract-test", version: "1.0.0" });
    try {
      await client.connect(transport);
      const list = await client.listTools();
      expect(list.tools).toHaveLength(4);
      const response = await client.callTool({
        name: "factory_discover",
        arguments: { corpus: demoCorpus },
      });
      expect(response.isError).not.toBe(true);
      const content = response.content as { type: string; text: string }[];
      expect(JSON.parse(content[0].text).candidates).toHaveLength(4);
      const draft = await client.callTool({
        name: "factory_draft",
        arguments: { corpus: demoCorpus, candidateId: "api-change" },
      });
      expect(draft.isError).not.toBe(true);
      const invalid = await client.callTool({
        name: "factory_validate",
        arguments: { yaml: "invalid: true" },
      });
      expect(invalid.isError).toBe(true);
    } finally {
      await client.close();
    }
  }, 20000);
});
