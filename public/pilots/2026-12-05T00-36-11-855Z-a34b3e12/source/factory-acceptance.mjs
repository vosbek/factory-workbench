import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

// Only the reviewed, dependency-free clsx source snapshot is loaded by this pilot.
const source = await readFile(process.argv[2], "utf8");
const { clsx, default: defaultExport } = await import(
  "data:text/javascript;base64," + Buffer.from(source).toString("base64")
);
const cases = [];
function check(name, kind, fn, examples = 1) {
  try {
    fn();
    cases.push({ name, kind, passed: true, examples });
  } catch (error) {
    cases.push({ name, kind, passed: false, examples, error: error.message });
  }
}
check("named and default exports agree", "unit", () =>
  assert.equal(clsx, defaultExport),
);
check("empty input produces an empty string", "unit", () =>
  assert.equal(clsx(), ""),
);
check("strings preserve order and spacing", "unit", () =>
  assert.equal(clsx("alpha", "beta", "gamma"), "alpha beta gamma"),
);
check("falsy scalar arguments are discarded", "unit", () =>
  assert.equal(clsx(false, 0, "", null, undefined, NaN, true), ""),
);
check("objects include only truthy keys", "unit", () =>
  assert.equal(clsx({ active: true, disabled: false, hidden: 0 }), "active"),
);
check("nested arrays flatten in order", "unit", () =>
  assert.equal(clsx(["alpha", [false, ["beta"]]], "gamma"), "alpha beta gamma"),
);
check("mixed inputs obey the documented API", "contract", () =>
  assert.equal(
    clsx("alpha", { enabled: 1, disabled: 0 }, [null, "beta"]),
    "alpha enabled beta",
  ),
);
check(
  "conditional class composition across 256 flag combinations",
  "property",
  () => {
    for (let mask = 0; mask < 256; mask++) {
      const flags = Object.fromEntries(
        Array.from({ length: 8 }, (_, i) => ["flag" + i, !!(mask & (1 << i))]),
      );
      const expected = Object.keys(flags)
        .filter((key) => flags[key])
        .join(" ");
      assert.equal(clsx(flags), expected, `mask=${mask}`);
    }
  },
  256,
);
check(
  "nesting and falsy insertion preserve 64 class sequences",
  "property",
  () => {
    for (let i = 0; i < 64; i++) {
      const tokens = Array.from({ length: i % 8 }, (_, j) => `item${i}_${j}`);
      assert.equal(clsx([false, tokens, [null]], undefined), tokens.join(" "));
    }
  },
  64,
);
process.stdout.write(
  JSON.stringify(
    {
      suite: "Factory pilot acceptance checks (not the upstream full suite)",
      cases,
      passed: cases.filter((c) => c.passed).length,
      failed: cases.filter((c) => !c.passed).length,
    },
    null,
    2,
  ) + "\n",
);
process.exitCode = cases.some((c) => !c.passed) ? 1 : 0;
