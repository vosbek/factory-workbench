import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("run workspace connects attempts, stages, evidence, fence and action decisions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/pilot.html");
  await expect(
    page.getByRole("heading", { name: "Injected bug and repair", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Checks", exact: true }),
  ).toContainText("Failed");
  await page.screenshot({ path: "docs/design/run-workspace.png" });
  await page
    .getByRole("button", {
      name: "objects include only truthy keys",
      exact: true,
    })
    .click();
  const inspector = page.getByRole("complementary", {
    name: "Evidence inspector",
  });
  await expect(inspector).toContainText("active disabled hidden");
  await expect(inspector.locator(".raw-data pre")).toBeHidden();
  await page.screenshot({ path: "docs/design/run-workspace-failure.png" });
  await page
    .getByRole("button", { name: "Inspect command / artifact" })
    .click();
  await expect(inspector).toContainText("Exited with code 1");
  await page.keyboard.press("Escape");
  await expect(inspector).toBeHidden();
  await expect(
    page.getByRole("button", {
      name: "objects include only truthy keys",
      exact: true,
    }),
  ).toBeFocused();
  await page
    .getByRole("button", { name: "Attempt 2 Retry", exact: true })
    .click();
  await expect(page.locator(".run-title-line")).toContainText(
    "Awaiting human evidence",
  );
  await expect(
    page.getByRole("columnheader", { name: "Previous attempt" }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Attempt 1: Verify behavior, Blocked",
      exact: true,
    })
    .click();
  await expect(page.locator(".run-stage-filter")).toContainText(
    "Verify behavior",
  );
  await page
    .getByRole("navigation", { name: "Run views" })
    .getByRole("button", { name: /Events/ })
    .click();
  await expect(
    page.getByRole("region", { name: "Events", exact: true }),
  ).toContainText("delivery");
  await page
    .getByRole("textbox", { name: "Search attempt events" })
    .fill("command.completed");
  await expect(page.locator(".run-event-table tbody tr")).toHaveCount(1);
  await page.locator(".run-event-table tbody button").first().click();
  await expect(inspector).toContainText("command.completed");
  await page.keyboard.press("Escape");
  await page
    .getByRole("navigation", { name: "Run views" })
    .getByRole("button", { name: /Next actions/ })
    .click();
  await expect(
    page.getByRole("region", { name: "Next actions", exact: true }),
  ).toContainText("Conditional");
  await page.getByRole("button", { name: /Start a fresh attempt/ }).click();
  await expect(inspector).toContainText("Hypothetical action");
  await page.keyboard.press("Escape");
  await page
    .getByRole("navigation", { name: "Recorded runs" })
    .getByRole("button", { name: /Out-of-scope write/ })
    .click();
  await page
    .getByRole("navigation", { name: "Run views" })
    .getByRole("button", { name: /Fence/ })
    .click();
  await expect(
    page.getByRole("region", { name: "Fence", exact: true }),
  ).toContainText("Outside the fence: package.json");
  await page.reload();
  await expect(
    page.getByRole("region", { name: "Fence", exact: true }),
  ).toContainText("Outside the fence: package.json");
  await page.goBack();
  await expect(
    page.getByRole("region", { name: "Next actions", exact: true }),
  ).toBeVisible();
});

test("run workspace handles search, keyboard inspection, accessible layout and mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/pilot.html?run=repair&attempt=1&tab=checks");
  await expect(
    page.getByRole("heading", { name: "Injected bug and repair", exact: true }),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "Find a run" }).fill("unmatched");
  await expect(page.getByText("No runs match", { exact: false })).toBeVisible();
  await page.getByRole("textbox", { name: "Find a run" }).fill("");
  await page.getByLabel("Failures only").check();
  await expect(page.locator(".run-table tbody tr")).toHaveCount(3);
  await page
    .getByRole("button", {
      name: "objects include only truthy keys",
      exact: true,
    })
    .click();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", {
      name: "objects include only truthy keys",
      exact: true,
    }),
  ).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "docs/design/run-workspace-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", {
      name: "objects include only truthy keys",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("complementary", { name: "Evidence inspector" }),
  ).toBeVisible();
  await expect(page.locator(".run-main")).toHaveJSProperty("inert", true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Close inspector" }).click();
  await expect(
    page.getByRole("button", {
      name: "objects include only truthy keys",
      exact: true,
    }),
  ).toBeFocused();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
});

test("workspace reports load failures and recovers without fabricating records", async ({
  page,
}) => {
  await page.route("**/pilot-latest.json", (route) =>
    route.fulfill({ status: 503, body: "Unavailable" }),
  );
  await page.goto("/pilot.html");
  await expect(page.getByRole("alert")).toContainText(
    "Cannot load recorded data (503)",
  );
  await page.unroute("**/pilot-latest.json");
  await page.getByRole("button", { name: "Retry loading session" }).click();
  await expect(
    page.getByRole("heading", { name: "Injected bug and repair", exact: true }),
  ).toBeVisible();
  await page.route("**/commands/10.json", (route) =>
    route.fulfill({ status: 404, body: "Missing" }),
  );
  await page
    .getByRole("button", {
      name: "Open command for objects include only truthy keys",
      exact: true,
    })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Cannot load recorded data (404)",
  );
  await expect(
    page.getByRole("complementary", { name: "Evidence inspector" }),
  ).toContainText("Evidence unavailable");
});
