import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("discover, inspect evidence, draft, and exercise gate decisions", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Process discovery" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Show repository coverage" }).click();
  await expect(page.locator(".assessment").getByRole("table")).toBeVisible();
  await page.getByRole("button", { name: "Create factory draft" }).click();
  await page.getByText("Edit factory YAML", { exact: true }).click();
  await page.getByRole("button", { name: "Validate YAML" }).click();
  await expect(page.getByRole("status")).toContainText("Valid schema");
  await page
    .getByRole("button", { name: "Missing evidence", exact: true })
    .click();
  await expect(page.locator(".evaluation-heading")).toContainText("Blocked");
  await expect(page.locator(".evaluation")).toContainText(
    "Missing contract evidence",
  );
  await page.getByRole("button", { name: "All reported checks pass" }).click();
  await expect(page.locator(".evaluation-heading")).toContainText(
    "Ready for handoff",
  );
  await page
    .getByRole("button", { name: "Outside the fence", exact: true })
    .click();
  await expect(page.locator(".evaluation")).toContainText(
    "Outside the fence: infra/production.tf",
  );
  await page
    .getByRole("button", { name: "Stale revision", exact: true })
    .click();
  await expect(page.locator(".evaluation-heading")).toContainText("Blocked");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export factory bundle" }).click();
  expect((await download).suggestedFilename()).toBe("factory-bundle.json");
  await page.getByRole("button", { name: "Evidence library" }).click();
  await page.getByRole("textbox", { name: "Search evidence" }).fill("obs-0-0");
  await expect(page.locator(".record-row")).toHaveCount(1);
  await page.locator(".record-row").click();
  await expect(page.locator(".evidence-detail")).toContainText("demo://jira");
  await page.getByRole("button", { name: /Policy proposals/ }).click();
  await expect(
    page.getByRole("heading", { name: "Prevent breaking contract" }),
  ).toBeVisible();
});
test("rejects invalid imports, accepts empty collections, and persists them", async ({
  page,
}) => {
  await page.goto("/");
  const upload = page.getByLabel("Import observations", { exact: true });
  await upload.setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"unexpected":true}'),
  });
  await expect(page.getByRole("alert")).toBeVisible();
  await upload.setInputFiles({
    name: "empty.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        name: "My team",
        mode: "imported",
        expectedRepositories: 27,
        records: [],
      }),
    ),
  });
  await expect(
    page.getByRole("heading", { name: "No classified work yet" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText("My team", { exact: true })).toBeVisible();
});
test("mobile fits the viewport and navigation remains usable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Reference" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Reference",
    }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("key screens pass automated accessibility checks", async ({ page }) => {
  await page.goto("/");
  for (const name of [
    "Process discovery",
    "Factory configuration",
    "Evidence library",
    "Reference",
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(result.violations).toEqual([]);
  }
});
