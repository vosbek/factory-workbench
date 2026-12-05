import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createHash } from "node:crypto";

test("public pilot explains real outcomes, filters and replays events, and exports artifacts", async ({
  page,
  request,
}) => {
  await page.goto("/pilot-report.html");
  await expect(
    page.getByRole("heading", {
      name: "lukeed/clsx: factory execution report",
    }),
  ).toBeVisible();
  await expect(page.locator("#results")).toContainText(
    "2 of 3 runs passed technical gates",
  );
  await expect(page.locator("#clean")).toContainText("Missing human evidence");
  await expect(page.locator("#fence")).toContainText(
    "Outside the fence: package.json",
  );
  await expect(page.locator("#repair")).toContainText("active disabled hidden");
  await expect(page.locator("#repair")).toContainText("scripted restoration");
  expect(
    await page
      .locator("img")
      .evaluateAll((images) =>
        images.every(
          (img) =>
            img instanceof HTMLImageElement &&
            img.complete &&
            img.naturalWidth > 0,
        ),
      ),
  ).toBe(true);
  await page
    .getByRole("combobox", { name: "Run", exact: true })
    .selectOption("repair");
  await page
    .getByRole("combobox", { name: "Stage", exact: true })
    .selectOption("verify");
  await page
    .getByRole("combobox", { name: "Loop", exact: true })
    .selectOption("repair");
  const matching = await page.locator(".event").count();
  expect(matching).toBeGreaterThan(0);
  await expect(page.locator(".event").first()).toContainText("repair / 2");
  await expect(page.locator(".event").first()).toContainText("repair / verify");
  await page.getByRole("button", { name: "Step through events" }).click();
  await expect(page.locator(".event")).toHaveCount(1);
  await page.locator(".event > td:last-child > details > summary").click();
  await expect(page.locator(".event .raw-data pre")).toContainText(
    "previousHash",
  );
  await page.getByRole("button", { name: "Show all events" }).click();
  await expect(page.locator(".event")).toHaveCount(matching);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page
    .getByRole("searchbox", { name: "Search", exact: true })
    .fill("write.prevented");
  await expect(page.locator(".event")).toHaveCount(1);
  await expect(page.locator(".event")).toContainText("Controller refused");
  await page
    .getByRole("searchbox", { name: "Search", exact: true })
    .fill("no-such-event-123");
  await expect(page.locator(".empty")).toContainText("No events match");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.getByRole("checkbox", { name: "Failures and stops only" }).check();
  expect(await page.locator(".event").count()).toBeGreaterThan(0);
  expect(await page.locator(".event:not(.attention)").count()).toBe(0);
  await page.locator('#repair [data-run][data-attempt="1"]').click();
  await expect(page.getByLabel("Run", { exact: true })).toHaveValue("repair");
  await expect(page.getByLabel("Attempt", { exact: true })).toHaveValue("1");
  await page.locator("#policy [data-event]").first().click();
  await expect(
    page.locator(".selected-event > td:last-child > details"),
  ).toHaveAttribute("open", "");
  await expect(page.locator(".selected-event .raw-data pre")).toContainText(
    "previousHash",
  );
  await page
    .getByRole("navigation", { name: "Report sections" })
    .getByRole("link", { name: "Results", exact: true })
    .click();
  expect(new URL(page.url()).pathname).toBe("/pilot-report.html");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Complete event log (JSONL)" }).click();
  expect((await download).suggestedFilename()).toBe("events.jsonl");
  for (const label of [
    "Factory policy",
    "Repository inventory",
    "Gardener proposal",
    "Artifact hashes",
  ]) {
    const href = await page
      .getByRole("link", { name: label, exact: true })
      .evaluate((a) => (a as HTMLAnchorElement).href);
    expect((await request.get(href)).ok()).toBe(true);
  }
});

test("public report is accessible and fits mobile, including expanded event details", async ({
  page,
}) => {
  await page.goto("/pilot-report.html");
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "docs/public-pilot-desktop.png" });
  await page.locator("#repair").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "docs/public-pilot-evidence.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .locator(".event > td:last-child > details > summary")
    .first()
    .click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "docs/public-pilot-mobile.png" });
});

test("execution paths distinguish observed transitions, blocked gates, forbidden scope and unsupported actions", async ({
  page,
}) => {
  await page.goto("/pilot-report.html");
  const select = page.getByLabel("Recorded state", { exact: true });
  await expect(select).toHaveValue("repair-1");
  const panel = page.locator("#snapshot-repair-1");
  await expect(panel.locator(".execution-trace")).toContainText("retry");
  await expect(panel.locator('[data-action="retry"]')).toContainText(
    "Conditional",
  );
  await expect(panel.locator('[data-action="accept"]')).toContainText(
    "Blocked",
  );
  await expect(panel.locator('[data-action="protected-write"]')).toContainText(
    "Forbidden",
  );
  await expect(panel.locator('[data-action="release"]')).toContainText(
    "Unsupported",
  );
  await panel
    .locator('[data-action="retry"] > td:last-child > details > summary')
    .click();
  await expect(panel.locator('[data-action="retry"]')).toContainText(
    "Hypothetical evaluation",
  );
  await expect(
    panel.locator('[data-action="retry"] .raw-data pre'),
  ).toBeHidden();
  await panel.locator("svg a[data-event]").first().click();
  await expect(
    page.locator(".selected-event > td:last-child > details"),
  ).toHaveAttribute("open", "");
  await select.selectOption("repair-2");
  await expect(panel).toBeHidden();
  await expect(
    page.locator('#snapshot-repair-2 [data-action="retry"]'),
  ).toContainText("Forbidden");
  await expect(
    page.locator('#snapshot-repair-2 [data-action="retry"]'),
  ).toContainText("limit 2");
  await select.selectOption("fence-1");
  await expect(page.locator("#snapshot-fence-1")).toContainText(
    "Scope rejected",
  );
  await expect(
    page.locator('#snapshot-fence-1 [data-action="rescope"]'),
  ).toContainText("Conditional");
  await select.selectOption("repair-1");
  await page.getByRole("button", { name: "Close event inspector" }).click();
  await panel
    .locator('[data-action="retry"] > td:last-child > details > summary')
    .click();
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page
    .locator("#transitions")
    .evaluate((element) => element.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: "docs/public-pilot-transitions.png" });
});

test("workspace inspector, clipboard, history and responsive navigation use real records", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.goto("/pilot-report.html#transitions");
  await page
    .getByRole("button", { name: "Copy revision", exact: true })
    .click();
  await expect(page.locator("#workspace-feedback")).toHaveText(
    "Source revision copied.",
  );
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "925494cf31bcd97d3337aacd34e659e80cae7fe2",
  );
  const failedNode = page.locator(
    '#snapshot-repair-1 svg a[aria-label*="verify fail"]',
  );
  await failedNode.click();
  const inspector = page.getByRole("complementary", {
    name: "Event inspector",
  });
  await expect(inspector).toBeVisible();
  await expect(inspector).toContainText("active disabled hidden");
  await expect(inspector).toContainText("commands/10.json");
  await page.getByRole("button", { name: "Copy event JSON" }).click();
  const copied = JSON.parse(
    await page.evaluate(() => navigator.clipboard.readText()),
  );
  expect(copied.type).toBe("stage.exited");
  expect(copied.details.outcome).toBe("fail");
  await page.getByRole("button", { name: "Next event", exact: true }).click();
  await expect(page.locator("#inspector-title")).toHaveText(
    `Event #${copied.sequence + 1}`,
  );
  await page
    .getByRole("button", { name: "Previous event", exact: true })
    .click();
  await expect(page.locator("#inspector-title")).toHaveText(
    `Event #${copied.sequence}`,
  );
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page
    .locator("#transitions")
    .evaluate((element) => element.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: "docs/design/workspace-inspector.png" });
  await page.keyboard.press("Escape");
  await expect(inspector).toBeHidden();
  await expect(failedNode).toBeFocused();
  await failedNode.click();
  await page
    .getByLabel("Recorded state", { exact: true })
    .selectOption("repair-2");
  await page.keyboard.press("Escape");
  await expect(
    page.getByLabel("Recorded state", { exact: true }),
  ).toBeFocused();
  await page
    .getByLabel("Recorded state", { exact: true })
    .selectOption("repair-1");
  await failedNode.click();
  await page.getByRole("button", { name: "View in ledger" }).click();
  await expect(inspector).toBeHidden();
  await expect(
    page.locator(".selected-event > td:last-child > details > summary"),
  ).toBeFocused();
  const navigation = page.getByRole("navigation", { name: "Report sections" });
  await navigation.getByRole("link", { name: "Policy", exact: true }).click();
  await navigation
    .getByRole("link", { name: "Artifacts", exact: true })
    .click();
  await page.goBack();
  expect(new URL(page.url()).hash).toBe("#policy");
  await expect(
    navigation.getByRole("link", { name: "Policy", exact: true }),
  ).toHaveAttribute("aria-current", "location");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await expect(
    page.getByRole("button", { name: "Toggle navigation" }),
  ).toHaveAttribute("aria-expanded", "true");
  await navigation.getByRole("link", { name: "Results", exact: true }).click();
  await expect(page.locator("#workspace-rail")).toHaveJSProperty("inert", true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.screenshot({ path: "docs/design/workspace-mobile.png" });
});

test("evidence opens as readable decisions and test results with intact original downloads", async ({
  page,
  request,
}) => {
  await page.goto("/pilot-report.html");
  await page.locator('#clean a[href$="evaluation.json.html"]').first().click();
  await expect(
    page.getByRole("heading", { name: "Gate decision", exact: true }),
  ).toBeVisible();
  await expect(page.locator("article")).toContainText("Missing human evidence");
  await expect(page.getByRole("table").first()).toBeVisible();
  await expect(page.locator(".raw-data pre")).toBeHidden();
  await page.getByRole("link", { name: "Back to execution report" }).click();
  await page
    .locator('#repair a[href$="commands/10.json.html"]')
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Command result", exact: true }),
  ).toBeVisible();
  await expect(page.locator("article")).toContainText("Exited with code 1");
  await expect(
    page.getByRole("row", { name: /objects include only truthy keys/ }),
  ).toContainText("Failed");
  await expect(page.locator("article")).toContainText("active disabled hidden");
  await expect(page.locator(".raw-data pre")).toBeHidden();
  const downloadLink = page.getByRole("link", {
    name: "Download original JSON",
  });
  const sourceUrl = await downloadLink.evaluate(
    (a) => (a as HTMLAnchorElement).href,
  );
  const original = await request.get(sourceUrl);
  const bytes = await original.body();
  const manifest = await (
    await request.get(new URL("../manifest.json", sourceUrl).href)
  ).json();
  expect(createHash("sha256").update(bytes).digest("hex")).toBe(
    manifest.artifacts.find(
      (a: { path: string }) => a.path === "commands/10.json",
    ).sha256,
  );
  const download = page.waitForEvent("download");
  await downloadLink.click();
  expect((await download).suggestedFilename()).toBe("10.json");
  await page.locator(".raw-data > summary").click();
  expect(JSON.parse(await page.locator(".raw-data pre").innerText())).toEqual(
    JSON.parse(bytes.toString()),
  );
  await page.locator(".raw-data > summary").click();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "docs/design/readable-command.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("link", { name: "Back to execution report" }).click();
  await page
    .getByRole("link", { name: "Gardener proposal", exact: true })
    .click();
  await expect(page.locator("article")).toContainText("Proposal only");
  await expect(page.locator("article")).toContainText("Policy changes applied");
  await expect(
    page.locator("article dd").filter({ hasText: /^No$/ }),
  ).toBeVisible();
  await expect(page.locator(".raw-data pre")).toBeHidden();
});
