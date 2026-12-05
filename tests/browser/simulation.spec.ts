import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("completed simulation preserves both attempts and explains what actually ran", async ({
  page,
  request,
}) => {
  const response = await request.get("/simulation-trace.json");
  expect(response.ok()).toBe(true);
  const report = await response.json();
  expect(report.mode).toBe("simulation");
  expect(report.draft.status).toBe("draft");
  expect(
    report.attempts.map(
      (a: { decision: { status: string } }) => a.decision.status,
    ),
  ).toEqual(["blocked", "ready-for-handoff"]);
  expect(report.attempts[1].run.attempt).toBe(2);
  expect(
    report.attempts[1].decision.stages.every(
      (s: { status: string }) => s.status === "pass",
    ),
  ).toBe(true);
  await page.goto("/simulation.html");
  await expect(
    page.getByRole("heading", {
      name: "From repeated work to a completed handoff.",
    }),
  ).toBeVisible();
  await expect(page.locator(".notice")).toContainText(
    "no application tests were run",
  );
  await expect(page.locator(".stage")).toHaveCount(5);
  await page.getByText("Capture intent", { exact: true }).click();
  await expect(page.locator(".stage").first()).toContainText(
    "demo-intent-intent",
  );
  await page
    .getByText("Inspect the candidate and its source references", {
      exact: true,
    })
    .click();
  await expect(page.locator(".readable-fields").first()).toBeVisible();
  await expect(page.locator(".raw-data pre")).toBeHidden();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download completed run" }).click();
  expect((await download).suggestedFilename()).toBe("simulation-run.json");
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
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
