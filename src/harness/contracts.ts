import { z } from "zod";
import { safePath } from "../core/schema";
import type { CommandResult } from "./process";

const editable = z
  .string()
  .max(200)
  .refine(
    (p) =>
      safePath(p) &&
      !p.endsWith("/") &&
      !p.split("/").some((x) => x.startsWith(".")) &&
      !/[\x00-\x1f:*?"<>|]/.test(p),
    "Unsafe editable file",
  );
export const TaskSchema = z
  .object({
    version: z.literal(1),
    id: z.string().regex(/^[a-z0-9-]{1,60}$/),
    title: z.string().min(1).max(200),
    repository: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
    source: z.string().min(1),
    revision: z.string().regex(/^[a-f0-9]{40}$/),
    instruction: z.string().min(1).max(10000),
    allowedFiles: z
      .array(editable)
      .min(1)
      .max(5)
      .refine((p) => new Set(p.map((s) => s.toLowerCase())).size === p.length),
    maxAttempts: z.number().int().min(1).max(5),
    agentTimeoutSeconds: z.number().int().min(10).max(600),
    verifier: z.literal("clsx-own-keys"),
  })
  .strict()
  .refine(
    (task) =>
      task.allowedFiles.length === 1 && task.allowedFiles[0] === "src/index.js",
    "The clsx-own-keys recipe permits only src/index.js",
  );
export type Task = z.infer<typeof TaskSchema>;
export const ProposalSchema = z
  .object({
    summary: z.string().min(1).max(4000),
    files: z
      .array(
        z
          .object({
            path: editable,
            baseSha256: z.string().regex(/^[a-f0-9]{64}$/),
            content: z.string().max(100000),
          })
          .strict(),
      )
      .min(1)
      .max(5),
  })
  .strict();
export type Proposal = z.infer<typeof ProposalSchema>;
export interface AgentRequest {
  task: Task;
  attempt: number;
  cwd: string;
  artifacts: string;
  files: { path: string; sha256: string; content: string }[];
  feedback: unknown;
  signal?: AbortSignal;
}
export interface AgentResult {
  command: CommandResult;
  proposal?: unknown;
  error?: string;
}
export interface HarnessAdapter {
  name: string;
  propose(request: AgentRequest): Promise<AgentResult>;
}

// Strict provider output shape; policy/path/hash checks are separately enforced by the controller.
export const proposalJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "files"],
  properties: {
    summary: { type: "string" },
    files: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["path", "baseSha256", "content"],
        properties: {
          path: { type: "string" },
          baseSha256: { type: "string" },
          content: { type: "string" },
        },
      },
    },
  },
};
