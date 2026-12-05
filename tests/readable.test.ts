import { describe, expect, it } from "vitest";
import {
  artifactHref,
  humanLabel,
  rawDisclosure,
  renderReadable,
} from "../public/readable.js";

describe("readable evidence", () => {
  it("preserves false, zero, empty and absent values without inventing success", () => {
    expect(renderReadable(false)).toBe("No");
    expect(renderReadable(0)).toBe("0");
    expect(renderReadable(null)).toContain("Not recorded (null)");
    expect(renderReadable(undefined)).toContain("Not provided");
    expect(renderReadable("")).toContain("Empty string");
    const html = renderReadable({
      status: "proposal-only",
      policyChangesApplied: false,
    });
    expect(html).toContain("Proposal only");
    expect(html).toContain("Policy changes applied</dt><dd>No");
    expect(html).not.toContain("Passed");
  });

  it("distinguishes blocked stages from stages not reached and retains reasons", () => {
    const html = renderReadable({
      status: "blocked",
      nextStage: "review",
      fence: [],
      stages: [
        {
          id: "review",
          status: "blocked",
          checks: [
            { id: "human", status: "fail", reason: "Missing human evidence" },
          ],
        },
        { id: "release", status: "waiting", checks: [] },
      ],
    });
    expect(html).toContain("Missing human evidence");
    expect(html).toContain("Blocked");
    expect(html).toContain("Not reached");
    expect(html).not.toContain("Passed");
  });

  it("renders structured command output while preserving failed assertions", () => {
    const record = {
      executable: "node",
      args: ["acceptance.mjs"],
      exitCode: 1,
      durationMs: 0,
      stdout: JSON.stringify({
        suite: "Contract",
        cases: [
          {
            name: "truthy keys",
            kind: "unit",
            passed: false,
            examples: 256,
            error: "Expected 'active'; got 'active disabled'",
          },
        ],
      }),
      stderr: "",
    };
    const before = JSON.stringify(record);
    const html = renderReadable(record);
    expect(html).toContain("Exited with code 1");
    expect(html).toContain("Planned examples");
    expect(html).toContain("Failed");
    expect(html).toContain(
      "Expected &#39;active&#39;; got &#39;active disabled&#39;",
    );
    expect(html).not.toContain("{&quot;suite&quot;");
    expect(renderReadable(record)).toBe(html);
    expect(JSON.stringify(record)).toBe(before);
  });

  it("escapes source text and links only known safe artifact paths", () => {
    const html = renderReadable(
      JSON.parse(
        '{"__proto__":"<img src=x onerror=alert(1)>","status":"constructor","artifact":"javascript:alert(1)"}',
      ),
      { files: new Set(["javascript:alert(1)"]) },
    );
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<a");
    expect(html).not.toContain("[object Object]");
    expect(html).toContain("constructor");
    expect(humanLabel("constructor")).toBe("Constructor");
    expect(
      renderReadable("commands/10.json", {
        files: new Set(["commands/10.json"]),
      }),
    ).toContain('href="views/commands/10.json.html"');
    expect(renderReadable("commands/10.json")).not.toContain("<a");
    for (const path of [
      "../x.json",
      "/x.json",
      "C:\\x.json",
      "%2e%2e/x.json",
      "x.json?y",
      "x.json#y",
    ]) {
      expect(() => artifactHref(path)).toThrow("Unsafe artifact path");
    }
  });

  it("keeps the raw record escaped and collapsed by default", () => {
    const html = rawDisclosure({ text: "</pre><script>alert(1)</script>" });
    expect(html).toContain('<details class="raw-data">');
    expect(html).not.toContain(" open");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;/pre&gt;");
  });

  it("retains manifest context and explicitly reports truncated collections", () => {
    const html = renderReadable({
      sessionId: "session-1",
      chainHead: "a".repeat(64),
      derivedExportsExcluded: ["index.html"],
      artifacts: [],
    });
    expect(html).toContain("session-1");
    expect(html).toContain("a".repeat(64));
    expect(html).toContain("index.html");
    expect(
      renderReadable(
        Array.from({ length: 201 }, () => ({
          id: "check",
          status: "fail",
          reason: "Missing",
        })),
      ),
    ).toContain("Showing 200 of 201 decisions");
  });
});
