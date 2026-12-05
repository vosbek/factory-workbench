import { mkdir, writeFile } from "node:fs/promises";
import { z } from "zod";
import { CorpusSchema, FactorySchema, RunSchema } from "../src/core/schema";
await mkdir("schemas", { recursive: true });
for (const [name, schema] of Object.entries({
  corpus: CorpusSchema,
  factory: FactorySchema,
  run: RunSchema,
})) {
  const json = z.toJSONSchema(schema);
  await writeFile(
    `schemas/${name}.schema.json`,
    JSON.stringify(
      {
        ...json,
        $comment:
          "Generated from src/core/schema.ts. Runtime validation also enforces uniqueness, safe paths, references, and required human gates.",
      },
      null,
      2,
    ) + "\n",
  );
}
