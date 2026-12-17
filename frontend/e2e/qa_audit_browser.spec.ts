import { expect, test } from "@playwright/test";

const ADMIN_EMAIL = "admin@forgeops.io";
const ADMIN_PASS = "ChangeMe!ForgeOps2026";

test.describe("ForgeOps QA Browser Audit (Registration, Workflow Cancel, Mobile, Perf)", () => {
  test("verifies protected route redirect, operator registration RBAC, workflow cancel UI, mobile responsiveness, and load latency", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Protected deep route redirects cleanly to /login
    await page.goto("/workflows");
    await expect(page).toHaveURL(/\/login/);

    const navTiming = await page.evaluate(() => {
      const entry = performance.getEntriesByType(
        "navigation"
      )[0] as PerformanceNavigationTiming | undefined;
      return entry
        ? {
            domContentLoadedMs: Math.round(
              entry.domContentLoadedEventEnd - entry.startTime
            ),
            loadEventMs: Math.round(entry.loadEventEnd - entry.startTime),
          }
        : null;
    });
    console.log("[BROWSER_PERF]", JSON.stringify(navTiming));
    expect(navTiming).not.toBeNull();
    expect(navTiming!.loadEventMs).toBeLessThan(10_000);

    // 2. Register a fresh operator via UI & verify backend-enforced RBAC view on Approvals
    const uniqueOp = `qa-op-${Date.now()}@forgeops.io`;
    await page.getByRole("button", { name: "Register Operator" }).click();
    await page.getByPlaceholder("Jordan Vance").fill("QA Browser Operator");
    await page.getByPlaceholder("admin@forgeops.io").fill(uniqueOp);
    await page.getByPlaceholder("••••••••").fill("QaBrowserPass1!");
    await page.getByRole("button", { name: /Create Operator Account/i }).click();
    await expect(
      page.getByRole("heading", { name: "AI Command Center" })
    ).toBeVisible();

    await page.getByRole("link", { name: "Approvals" }).first().click();
    await expect(
      page.getByText(/cannot approve or reject workflows/i)
    ).toBeVisible();

    // Create high-risk request as operator, run AI -> awaiting approval, then cancel via Workflows page
    await page.getByRole("link", { name: "Requests" }).first().click();
    await page.getByRole("button", { name: "New Request" }).click();
    const cancelTitle = `E2E Cancel Workflow ${Date.now()}`;
    await page
      .getByPlaceholder("Elevated 502 errors on payments-api")
      .fill(cancelTitle);
    await page
      .getByPlaceholder(/Describe symptoms/i)
      .fill("High severity payments-api spike cancelled from Workflows console.");
    await page.getByRole("button", { name: "Submit Request" }).click();

    const row = page.locator("tr", { hasText: cancelTitle });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Run AI" }).click();
    await expect(row.getByText(/awaiting approval/i)).toBeVisible();

    await page.getByRole("link", { name: "Workflows" }).first().click();
    await expect(
      page.getByRole("button", { name: /Cancel Workflow/i })
    ).toBeVisible();
    await page.getByRole("button", { name: /Cancel Workflow/i }).click();
    await expect(page.getByText(/Cancelled workflow wf-/i)).toBeVisible();

    // Sign out operator & verify mobile viewport responsiveness as Admin
    await page.getByRole("button", { name: "Sign Out" }).first().click();
    await expect(page).toHaveURL(/\/login/);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByPlaceholder("admin@forgeops.io").fill(ADMIN_EMAIL);
    await page.getByPlaceholder("••••••••").fill(ADMIN_PASS);
    await page
      .getByRole("button", { name: /Sign In to Command Center/i })
      .click();
    await expect(
      page.getByRole("heading", { name: "AI Command Center" })
    ).toBeVisible();

    // Mobile horizontal navigation bar must be usable with no severe horizontal document overflow
    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowPx).toBeLessThanOrEqual(2);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
