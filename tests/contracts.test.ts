import { it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { z } from "zod";
import { CorpusSchema, FactorySchema, RunSchema } from "../src/core/schema";
import { parseFactory } from "../src/core/factory";

it("published schemas stay aligned with runtime contracts and validate shipped examples", async () => {
  const ajv = new Ajv2020({ strict: false });
  addFormats(ajv);
  const contracts = {
    corpus: CorpusSchema,
    factory: FactorySchema,
    run: RunSchema,
  };
  for (const [name, schema] of Object.entries(contracts)) {
    const published = JSON.parse(
      await readFile(`schemas/${name}.schema.json`, "utf8"),
    );
    const { $comment: _, ...shape } = published;
    expect(shape).toEqual(z.toJSONSchema(schema));
    const raw = await readFile(
      `examples/${name === "factory" ? "factory.yaml" : `${name}.json`}`,
      "utf8",
    );
    const data = name === "factory" ? parseFactory(raw) : JSON.parse(raw);
    expect(ajv.compile(published)(data)).toBe(true);
  }
});
