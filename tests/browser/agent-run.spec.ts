import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("actual coding CLI execution exposes baseline, patch, independent checks and isolation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/pilot.html?source=agent");
  await expect(
    page.getByRole("heading", {
      name: "Exclude inherited object keys",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".run-title-line")).toContainText(
    "Awaiting human evidence",
  );
  await expect(page.locator(".run-table tbody tr")).toHaveCount(13);
  await expect(page.locator(".run-table tbody")).not.toContainText("Failed");
  await page
    .getByRole("button", { name: "Baseline verification", exact: true })
    .click();
  const inspector = page.getByRole("complementary", {
    name: "Evidence inspector",
  });
  await expect(inspector).toContainText(
    "inherited enumerable keys are excluded",
  );
  await expect(inspector).toContainText("Failed");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Change diff", exact: true }).click();
  await expect(inspector).toContainText(
    "diff --git a/src/index.js b/src/index.js",
  );
  await expect(inspector.locator(".raw-data pre")).toBeHidden();
  await page.screenshot({ path: "docs/design/codex-run.png" });
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Container isolation", exact: true })
    .click();
  await expect(inspector).toContainText("EROFS");
  await expect(inspector).toContainText("External Interfaces");
  await page.keyboard.press("Escape");
  await page
    .getByRole("navigation", { name: "Run views" })
    .getByRole("button", { name: /Events/ })
    .click();
  await expect(
    page.getByRole("region", { name: "Events", exact: true }),
  ).toContainText("harness.completed");
  expect(new URL(page.url()).searchParams.get("source")).toBe("agent");
  await page.reload();
  await expect(
    page.getByRole("region", { name: "Events", exact: true }),
  ).toContainText("harness.completed");
});
