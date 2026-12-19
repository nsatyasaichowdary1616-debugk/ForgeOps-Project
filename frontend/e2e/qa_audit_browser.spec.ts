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

    // 1b. Verify lightweight static schematic preview before login & sign in via Recruiter Demo Access ("Fill & Sign In")
    await expect(page.getByTestId("recruiter-demo-card")).toBeVisible();
    await expect(page.getByTestId("login-static-preview")).toBeVisible();
    await expect(page.getByTestId("agent-node-knowledge")).toHaveCount(0);

    await page.getByTestId("recruiter-fill-signin").click();
    await expect(
      page.getByRole("heading", { name: "AI Command Center" })
    ).toBeVisible();
    await expect(page.getByTestId("account-menu-button")).toContainText(
      /viewer/i
    );
    // Recruiter viewer sees interactive Chain Canvas after sign-in
    await page.getByRole("link", { name: "AI Agents" }).first().click();
    await expect(page.getByText("Multi-Agent Orchestration Canvas")).toBeVisible();
    await page.getByTestId("agent-node-knowledge").first().click();
    await expect(page.getByTestId("agent-details-panel")).toContainText(
      "Contract & Token Budget"
    );

    await page.getByTestId("account-menu-button").click();
    await page.getByTestId("header-logout-button").click();
    await expect(page).toHaveURL(/\/login/);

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
    await expect(page.getByTestId("workflow-banner-cancelled")).toBeVisible();

    // Verify Multi-Agent Orchestration Canvas & node selection on AI Agents page
    await page.getByRole("link", { name: "AI Agents" }).first().click();
    await expect(page.getByText("Multi-Agent Orchestration Canvas")).toBeVisible();
    await page.getByTestId("agent-node-policy").first().click();
    await expect(
      page.getByTestId("agent-details-panel").getByRole("heading", { name: "Policy Agent" })
    ).toBeVisible();
    await expect(page.getByTestId("agent-execution-timeline")).toBeVisible();

    // Check Operator Settings account section, top-right account menu & Logout -> redirect -> protected route block
    await page.getByRole("link", { name: "Settings" }).first().click();
    await expect(page.getByTestId("settings-account-card")).toBeVisible();
    await expect(page.getByText(/Admin Account Management Restricted/i)).toBeVisible();
    await expect(page.getByTestId("settings-logout-button")).toBeVisible();

    const accountMenuBtn = page.getByTestId("account-menu-button");
    await expect(accountMenuBtn).toContainText(uniqueOp);
    await expect(accountMenuBtn).toContainText(/operator/i);

    // Operator API approval attempt must fail with 403 on backend
    const opToken = await page.evaluate(() =>
      localStorage.getItem("forgeops_access_token")
    );
    expect(opToken).toBeTruthy();
    const unauthApproveRes = await page.request.post(
      "http://127.0.0.1:8000/api/v1/approvals/0f2c35bc-7583-4f58-8c94-becb3773e0c1/approve",
      {
        headers: { Authorization: `Bearer ${opToken}` },
        data: { comment: "unauthorized e2e check" },
      }
    );
    expect(unauthApproveRes.status()).toBe(403);

    // Logout via top-right account menu -> clears token -> redirects to /login
    await accountMenuBtn.click();
    await page.getByTestId("header-logout-button").click();
    await expect(page).toHaveURL(/\/login/);
    const clearedToken = await page.evaluate(() =>
      localStorage.getItem("forgeops_access_token")
    );
    expect(clearedToken).toBeNull();

    // Protected routes cannot be accessed after logout
    await page.goto("/approvals");
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/login/);

    // Operator logs in again, then logs out from Settings page
    await page.getByPlaceholder("admin@forgeops.io").fill(uniqueOp);
    await page.getByPlaceholder("••••••••").fill("QaBrowserPass1!");
    await page
      .getByRole("button", { name: /Sign In to Command Center/i })
      .click();
    await expect(
      page.getByRole("heading", { name: "AI Command Center" })
    ).toBeVisible();
    await page.getByRole("link", { name: "Settings" }).first().click();
    await page.getByTestId("settings-logout-button").click();
    await expect(page).toHaveURL(/\/login/);

    // Admin/Owner login verifies mobile responsiveness, Admin Settings visibility & Approvals action buttons
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByPlaceholder("admin@forgeops.io").fill(ADMIN_EMAIL);
    await page.getByPlaceholder("••••••••").fill(ADMIN_PASS);
    await page
      .getByRole("button", { name: /Sign In to Command Center/i })
      .click();
    await expect(
      page.getByRole("heading", { name: "AI Command Center" })
    ).toBeVisible();

    await page.getByRole("link", { name: "Approvals" }).first().click();
    await expect(
      page.getByRole("button", { name: /Approve & Resume/i }).first()
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Reject" }).first()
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
