import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { CorpusSchema, RunSchema } from "./core/schema";
import { discover, assess, garden } from "./core/discovery";
import {
  draftFactory,
  parseFactory,
  factoryYaml,
  evaluate,
} from "./core/factory";

const server = new McpServer({ name: "factory-workbench", version: "0.1.0" });
const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
const result = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
});
server.registerTool(
  "factory_discover",
  {
    description:
      "Find candidate work loops, observation gaps, and inferred team handoffs. Frequency never grants approval.",
    inputSchema: { corpus: CorpusSchema },
    annotations,
  },
  async ({ corpus }) =>
    result({
      candidates: discover(corpus),
      assessment: assess(corpus),
      gardener: garden(corpus),
    }),
);
server.registerTool(
  "factory_draft",
  {
    description:
      "Create a draft YAML factory from a discovered candidate. The output requires qualification.",
    inputSchema: { corpus: CorpusSchema, candidateId: z.string() },
    annotations,
  },
  async ({ corpus, candidateId }) => {
    const c = discover(corpus).find((x) => x.id === candidateId);
    if (!c) throw new Error("Candidate not found");
    return result({ yaml: factoryYaml(draftFactory(c)) });
  },
);
server.registerTool(
  "factory_validate",
  {
    description:
      "Validate a Factory Workbench YAML document. This is not Warp configuration.",
    inputSchema: { yaml: z.string().max(250000) },
    annotations,
  },
  async ({ yaml }) => result({ valid: true, factory: parseFactory(yaml) }),
);
server.registerTool(
  "factory_evaluate",
  {
    description:
      "Evaluate declared evidence and scope deterministically. Does not authenticate producers, execute tests, enforce a sandbox, merge, or deploy.",
    inputSchema: {
      yaml: z.string().max(250000),
      run: RunSchema,
      now: z.string().datetime({ offset: true }),
    },
    annotations,
  },
  async ({ yaml, run, now }) =>
    result(await evaluate(parseFactory(yaml), run, now)),
);
await server.connect(new StdioServerTransport());
