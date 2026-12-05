import { z } from "zod";
import { type CommandResult } from "./process";

export const expectedChecks = [
  "named and default exports agree",
  "empty input produces an empty string",
  "strings preserve order and spacing",
  "falsy scalar arguments are discarded",
  "objects include only truthy keys",
  "nested arrays flatten in order",
  "mixed inputs obey the documented API",
  "conditional class composition across 256 flag combinations",
  "nesting and falsy insertion preserve 64 class sequences",
  "inherited enumerable keys are excluded",
  "null prototypes and shadowed hasOwnProperty work",
  "prototype isolation across 256 combinations",
];
const SuiteSchema = z
  .object({
    suite: z.string(),
    cases: z.array(
      z
        .object({
          name: z.string(),
          kind: z.enum(["unit", "contract", "property"]),
          passed: z.boolean(),
          examples: z.number().int().positive(),
          error: z.string().optional(),
        })
        .strict(),
    ),
    passed: z.number().int(),
    failed: z.number().int(),
  })
  .strict();
export function parseVerification(result: CommandResult) {
  if (
    result.termination !== "exited" ||
    ![0, 1].includes(result.exitCode ?? -1)
  )
    throw new Error("Verifier did not complete normally");
  const suite = SuiteSchema.parse(JSON.parse(result.stdout));
  if (
    suite.cases.length !== expectedChecks.length ||
    new Set(suite.cases.map((c) => c.name)).size !== expectedChecks.length ||
    expectedChecks.some((name) => !suite.cases.some((c) => c.name === name))
  )
    throw new Error("Verifier omitted or duplicated required checks");
  const kinds = [
    "unit",
    "unit",
    "unit",
    "unit",
    "unit",
    "unit",
    "contract",
    "property",
    "property",
    "contract",
    "unit",
    "property",
  ];
  const examples = [1, 1, 1, 1, 1, 1, 1, 256, 64, 1, 1, 256];
  if (
    expectedChecks.some((name, i) => {
      const item = suite.cases.find((c) => c.name === name)!;
      return item.kind !== kinds[i] || item.examples !== examples[i];
    })
  )
    throw new Error("Verifier changed required check kinds or example counts");
  const failed = suite.cases.filter((c) => !c.passed).length;
  if (
    failed !== suite.failed ||
    suite.passed !== suite.cases.length - failed ||
    result.exitCode !== (failed ? 1 : 0)
  )
    throw new Error("Verifier exit and reported checks disagree");
  return suite;
}
export interface VerificationResult {
  syntax: CommandResult;
  behavior: CommandResult;
  suite: ReturnType<typeof parseVerification>;
}
export interface Verifier {
  verify(cwd: string, signal?: AbortSignal): Promise<VerificationResult>;
}
