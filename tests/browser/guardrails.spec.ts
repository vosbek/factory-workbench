import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

test("owner can inspect a rule's purpose, save a bound curation draft, and export it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto("/pilot.html?source=agent&tab=fence");
  const panel = page.getByRole("region", { name: "Guardrail rationale" });
  await expect(panel).toBeVisible();
  await panel
    .getByRole("button", { name: "Retry budget", exact: true })
    .click();
  await expect(panel).toContainText("At most 2 attempts");
  await expect(panel).toContainText("Selection rationale not recorded");
  await expect(panel).toContainText("Why allow 2 attempts?");
  await panel
    .getByText("Policy source and current attempt evidence", { exact: true })
    .click();
  await expect(panel).toContainText("Attempt 1; limit 2.");
  await page.locator(".run-main").evaluate((element) => {
    element.scrollTop = 0;
  });
  await page.screenshot({
    path: "docs/design/guardrail-rationale.png",
    fullPage: true,
  });
  await panel.getByText("Record a curation draft", { exact: true }).click();
  await panel
    .getByLabel("Recommendation", { exact: true })
    .selectOption("change");
  await panel
    .getByLabel("Reviewer name (self-reported)")
    .fill("Application owner");
  await panel
    .getByLabel("Why is this recommendation appropriate for this application?")
    .fill(
      "Allow one correction after a test failure; stop if the same failure recurs.",
    );
  await panel
    .getByLabel("Supporting evidence or evidence still needed")
    .fill(
      "Need failure histories from more than the current successful attempt.",
    );
  await panel
    .getByLabel("Cost and accepted uncertainty")
    .fill("A recoverable second failure would require manual triage.");
  await panel
    .getByLabel("Proposed policy change", { exact: true })
    .fill(
      "Keep the attempt ceiling at two; propose a repeated-failure stop condition in the controller.",
    );
  await panel.getByRole("button", { name: "Save curation draft" }).click();
  await expect(panel.getByRole("status")).toContainText(
    "Enforcement is unchanged",
  );
  const downloadPromise = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Download saved review" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(
    /^guardrail-attempt-limit-.*\.md$/,
  );
  const content = await readFile((await download.path())!, "utf8");
  expect(content).toContain("Not an approval or a policy change");
  expect(content).toContain("Need failure histories");
  await page.reload();
  await panel
    .getByRole("button", { name: "Retry budget", exact: true })
    .click();
  await expect(panel).toContainText("Local draft");
  await expect(panel).toContainText("Allow one correction");
  await expect(panel).toContainText("Selection rationale not recorded");
  await panel.getByText("Edit curation draft", { exact: true }).click();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "docs/design/guardrail-rationale-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await panel.getByLabel("Select a guardrail").selectOption("check:unit");
  await panel
    .getByText("Policy source and current attempt evidence", { exact: true })
    .click();
  await panel.getByRole("button", { name: /Inspect evidence:/ }).click();
  const inspector = page.getByRole("complementary", {
    name: "Evidence inspector",
  });
  await expect(inspector).toContainText(
    "inherited enumerable keys are excluded",
  );
  await page.keyboard.press("Escape");
  await expect(
    panel.getByRole("button", { name: /Inspect evidence:/ }),
  ).toBeFocused();
  await page.goto("/pilot.html?tab=fence");
  await panel.getByLabel("Select a guardrail").selectOption("attempt-limit");
  await expect(panel).toContainText("No curation draft saved");
});

test("draft designer explains template choices and treats user text as data", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create factory draft" }).click();
  const panel = page.getByRole("region", { name: "Guardrail rationale" });
  await expect(panel).toContainText("Template recommendation");
  await panel
    .getByRole("button", { name: "Retry budget", exact: true })
    .click();
  await expect(panel).toContainText("not calibrated");
  await panel.getByText("Record a curation draft", { exact: true }).click();
  await panel.getByLabel("Reviewer name (self-reported)").fill("Owner");
  const payload = '<img src=x onerror="window.injected=true">';
  await panel
    .getByLabel("Why is this recommendation appropriate for this application?")
    .fill(payload);
  await panel
    .getByLabel("Supporting evidence or evidence still needed")
    .fill("Need measured retry outcomes.");
  await panel.getByLabel("Cost and accepted uncertainty").fill("Unknown.");
  await panel.getByRole("button", { name: "Save curation draft" }).click();
  await expect(panel.locator(".gr-saved")).toContainText(payload);
  expect(
    await page.evaluate(
      () => (window as unknown as { injected?: boolean }).injected,
    ),
  ).toBeUndefined();
  await panel.getByRole("button", { name: "Change size", exact: true }).click();
  await expect(panel).toContainText("No curation draft saved");
});
