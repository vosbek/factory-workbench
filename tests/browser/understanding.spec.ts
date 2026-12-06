import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("process review connects the interpretation to opposing sources and work-item history", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "Process review", exact: true }),
  ).toContainText("Resolve the conflicting records");
  const conflict = page.getByRole("region", {
    name: "Conflicting evidence",
    exact: true,
  });
  await expect(conflict).toContainText("Preserve backwards compatibility");
  await expect(conflict).toContainText("provider changed a response field");
  await expect(
    page.getByRole("table", { name: "Evidence coverage by work item" }),
  ).toContainText("DEMO-102");
  await page.screenshot({
    path: "docs/design/process-understanding.png",
    fullPage: true,
  });
  await conflict
    .getByRole("button", { name: /Consumer contract changed/ })
    .click();
  const detail = page.locator(".evidence-detail");
  await expect(detail).toContainText("What this record contributes");
  await expect(detail).toContainText("correction observation for DEMO-102");
  await detail
    .getByText("Related records for DEMO-102 (7)", { exact: true })
    .click();
  await expect(detail.locator(".u-record-history li")).toHaveCount(7);
  await detail
    .getByRole("region", { name: "Conflicting evidence" })
    .getByRole("button", { name: /Design/ })
    .click();
  await expect(detail).toContainText("design observation for DEMO-102");
  await expect(
    detail.getByRole("region", { name: "Conflicting evidence" }),
  ).toContainText("provider changed a response field");
  await detail
    .getByRole("button", { name: "API contract change", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Process discovery", exact: true }),
  ).toBeVisible();
});

test("configuration and proposals explain decisions before technical representation", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Create factory draft", exact: true })
    .click();
  const overview = page.getByRole("region", { name: "Factory overview" });
  await expect(overview).toContainText("This is a draft");
  await expect(overview).toContainText(
    "Responsibilities and required evidence",
  );
  await expect(overview.locator(".u-stage-list > li")).toHaveCount(5);
  await expect(page.getByLabel("Factory YAML", { exact: true })).toBeHidden();
  await page.getByText("Edit factory YAML", { exact: true }).click();
  const validYaml = await page
    .getByLabel("Factory YAML", { exact: true })
    .inputValue();
  await page.getByLabel("Factory YAML", { exact: true }).fill("invalid: true");
  await expect(page.getByRole("alert")).toContainText(
    "No valid factory configuration",
  );
  await expect(overview).toHaveCount(0);
  await page.getByLabel("Factory YAML", { exact: true }).fill(validYaml);
  await expect(overview).toBeVisible();
  await expect(page.getByLabel("Factory YAML", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Policy proposals/ }).click();
  const proposal = page.locator(".proposal").filter({
    has: page.getByRole("heading", {
      name: "Prevent breaking contract",
      exact: true,
    }),
  });
  await expect(proposal).toContainText(
    "3 correction records across 3 distinct work items",
  );
  await expect(proposal).toContainText(
    "specific policy diff and completed validation are not included",
  );
  await expect(
    proposal.getByRole("button", { name: /Consumer contract changed/ }),
  ).toHaveCount(3);
  await expect(proposal).toContainText(
    "requirement, not a completed test result",
  );
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Process discovery", exact: true })
    .click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  const coverage = page.getByRole("region", {
    name: "Work-item coverage table",
    exact: true,
  });
  await coverage.scrollIntoViewIfNeeded();
  await expect(coverage).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "docs/design/process-understanding-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Reference", exact: true }).click();
  await page
    .getByRole("button", { name: "Is this factory ready to use?", exact: true })
    .click();
  await expect(overview).toBeVisible();
});

test("attempt interpretation separates a repaired attempt from the earlier failure", async ({
  page,
}) => {
  await page.goto("/pilot.html?run=repair&attempt=1");
  const interpretation = page.getByRole("region", {
    name: "Attempt interpretation",
  });
  await expect(interpretation).toContainText("Verify behavior needs attention");
  await interpretation
    .getByText("What changed across attempts", { exact: true })
    .click();
  await interpretation
    .getByRole("button", { name: "Inspect attempt 2", exact: true })
    .click();
  await expect(interpretation.getByRole("heading", { level: 2 })).toHaveText(
    "Owner review required",
  );
  await expect(interpretation).toContainText("0 failed");
  await interpretation
    .getByRole("button", { name: "Review handoff conditions", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Next actions", exact: true }),
  ).toContainText("these controls do not execute");
  await page.goto("/pilot.html?run=boundary&attempt=1");
  // Select by its visible name rather than depending on an internal run ID.
  await page
    .getByRole("navigation", { name: "Recorded runs" })
    .getByRole("button", { name: /Out-of-scope write/ })
    .click();
  await expect(interpretation).toContainText("Policy blocks this attempt");
  await expect(interpretation).toContainText(
    "No command check results were recorded",
  );
  await interpretation
    .getByRole("button", { name: "Review blocking rules", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Fence", exact: true }),
  ).toBeVisible();
});
