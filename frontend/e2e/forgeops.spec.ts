import { expect, test } from "@playwright/test";

const ADMIN_EMAIL = "admin@forgeops.io";
const ADMIN_PASS = "ChangeMe!ForgeOps2026";

test.describe("ForgeOps Full-Stack E2E Journeys", () => {
  test("authenticates, navigates all 10 modules, runs AI workflows, HITL approve/reject, RAG, tools, and settings", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Unauthenticated redirect & invalid login check
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);

    await page.getByPlaceholder("admin@forgeops.io").fill(ADMIN_EMAIL);
    await page.getByPlaceholder("••••••••").fill("WrongPassword1!");
    await page
      .getByRole("button", { name: /Sign In to Command Center/i })
      .click();
    await expect(page.getByText(/Invalid email or password/i)).toBeVisible();

    // Valid login
    await page.getByPlaceholder("••••••••").fill(ADMIN_PASS);
    await page
      .getByRole("button", { name: /Sign In to Command Center/i })
      .click();
    await expect(
      page.getByRole("heading", { name: "AI Command Center" })
    ).toBeVisible();

    // Reload verifies JWT session persistence via /auth/me
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "AI Command Center" })
    ).toBeVisible();

    // 2. Navigate all 10 modules cleanly
    const navRoutes = [
      { link: "Requests", heading: "Operational Requests" },
      { link: "Workflows", heading: "LangGraph Workflows" },
      { link: "AI Agents", heading: "Specialized AI Agents" },
      { link: "Knowledge Center", heading: "Enterprise Knowledge Center" },
      { link: "Approvals", heading: "Human Approval Center" },
      { link: "Integrations", heading: "Tool Execution Center & Integrations" },
      { link: "Observability", heading: "Observability & Reliability" },
      { link: "Audit Logs", heading: "Immutable Audit Logs" },
      { link: "Settings", heading: "Platform Settings & Governance" },
      { link: "Command Center", heading: "AI Command Center" },
    ];
    for (const nav of navRoutes) {
      await page.getByRole("link", { name: nav.link }).first().click();
      await expect(
        page.getByRole("heading", { name: nav.heading })
      ).toBeVisible();
    }

    // 3. Knowledge Center RAG Upload -> Query -> Citations -> Delete
    await page.getByRole("link", { name: "Knowledge Center" }).first().click();
    const runTag = `${Date.now()}`;
    const docName = `e2e-runbook-${runTag}.txt`;
    await page.locator('input[type="file"]').setInputFiles({
      name: docName,
      mimeType: "text/plain",
      buffer: Buffer.from(
        `E2E Payments Runbook ${runTag}: On UPSTREAM_502 errors, verify stripe-gateway pool saturation and drain unhealthy pods.`
      ),
    });
    await page.getByRole("button", { name: "Index Document" }).click();
    await expect(page.getByText(docName, { exact: true })).toBeVisible();

    await page
      .getByPlaceholder(/Ask an operational question/i)
      .fill(`How to handle UPSTREAM_502 stripe-gateway ${runTag}?`);
    await page.getByRole("button", { name: "Query RAG" }).click();
    await expect(page.getByText(/Grounded Answer/i)).toBeVisible();
    await expect(
      page.getByText(new RegExp(`\\[1\\] ${docName}`)).first()
    ).toBeVisible();

    // 4. Requests: Create -> Edit -> Cancel + Persistence
    await page.getByRole("link", { name: "Requests" }).first().click();
    await page.getByRole("button", { name: "New Request" }).click();
    const cancelTitle = `E2E Cancel Test ${Date.now()}`;
    await page
      .getByPlaceholder("Elevated 502 errors on payments-api")
      .fill(cancelTitle);
    await page
      .getByPlaceholder(/Describe symptoms/i)
      .fill("Testing request edit and cancellation persistence end-to-end.");
    await page.getByRole("button", { name: "Submit Request" }).click();
    await expect(page.getByText(cancelTitle).first()).toBeVisible();

    // Edit & Cancel that row
    const cancelRow = page.locator("tr", { hasText: cancelTitle });
    await cancelRow.getByTitle("Edit request").click();
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText(/Updated REQ-/i)).toBeVisible();

    await cancelRow.getByTitle("Cancel request").click();
    await page
      .getByPlaceholder(/Reason for cancellation/i)
      .fill("E2E verification cancel");
    await page.getByRole("button", { name: "Confirm Cancel" }).click();
    await expect(cancelRow.getByText(/cancelled/i)).toBeVisible();

    // 5. AI Workflow + HITL Approve Journey
    await page.getByRole("button", { name: "New Request" }).click();
    const approveTitle = `E2E Critical 502 ${Date.now()}`;
    await page
      .getByPlaceholder("Elevated 502 errors on payments-api")
      .fill(approveTitle);
    await page.locator("form select").nth(1).selectOption("critical");
    await page
      .getByPlaceholder(/Describe symptoms/i)
      .fill("Critical UPSTREAM_502 errors on payments-api requiring ticket and alert.");
    await page.getByRole("button", { name: "Submit Request" }).click();
    const approveRow = page.locator("tr", { hasText: approveTitle });
    await expect(approveRow).toBeVisible();
    await approveRow.getByRole("button", { name: "Run AI" }).click();
    await expect(approveRow.getByText(/awaiting approval/i)).toBeVisible();

    // Approve in Human Approval Center
    await page.getByRole("link", { name: "Approvals" }).first().click();
    await expect(
      page.getByPlaceholder(/Authorization note/i).first()
    ).toBeVisible();
    await page
      .getByPlaceholder(/Authorization note/i)
      .first()
      .fill("Approved via Playwright E2E");
    await page
      .getByRole("button", { name: /Approve & Resume/i })
      .first()
      .click();
    await expect(
      page.getByText(/Action approved and workflow resumed/i)
    ).toBeVisible();

    // Verify completed workflow & report in Workflows page
    await page.getByRole("link", { name: "Workflows" }).first().click();
    await expect(
      page.getByText(/Reporting Agent — Structured Operational Report/i)
    ).toBeVisible();

    // 6. AI Workflow + HITL Reject Journey
    await page.getByRole("link", { name: "Requests" }).first().click();
    await page.getByRole("button", { name: "New Request" }).click();
    const rejectTitle = `E2E Freeze Deploy ${Date.now()}`;
    await page
      .getByPlaceholder("Elevated 502 errors on payments-api")
      .fill(rejectTitle);
    await page.locator("form select").nth(0).selectOption("deployment");
    await page.locator("form select").nth(1).selectOption("high");
    await page
      .getByPlaceholder(/Describe symptoms/i)
      .fill("Unscheduled production deployment on auth-gateway during freeze.");
    await page.getByRole("button", { name: "Submit Request" }).click();
    const rejectRow = page.locator("tr", { hasText: rejectTitle });
    await rejectRow.getByRole("button", { name: "Run AI" }).click();
    await expect(rejectRow.getByText(/awaiting approval/i)).toBeVisible();

    await page.getByRole("link", { name: "Approvals" }).first().click();
    // Blank rejection shows validation error
    await page.getByRole("button", { name: "Reject" }).first().click();
    await expect(
      page.getByText(/rejection comment .* is required/i)
    ).toBeVisible();

    await page
      .getByPlaceholder(/Authorization note/i)
      .first()
      .fill("Freeze window active");
    await page.getByRole("button", { name: "Reject" }).first().click();
    await expect(
      page.getByText(/Action rejected and workflow halted/i)
    ).toBeVisible();

    // 7. Tool Execution Center (Success + Failure scenario)
    await page.getByRole("link", { name: "Integrations" }).first().click();
    await page.getByRole("button", { name: /Run Allowlisted Tool/i }).click();
    await expect(page.getByText(/"status": "degraded"/)).toBeVisible();

    await page.getByRole("button", { name: /incident_ticket_update/i }).click();
    await page.getByRole("button", { name: /Run Allowlisted Tool/i }).click();
    await expect(page.getByText(/not found/i).first()).toBeVisible();

    // 8. Audit Logs detail modal
    await page.getByRole("link", { name: "Audit Logs" }).first().click();
    await page.locator("tbody tr").first().click();
    await expect(page.getByText(/Correlation ID:/i)).toBeVisible();
    await page.locator("div.fixed button").first().click();

    // 9. Knowledge Center cleanup
    await page.getByRole("link", { name: "Knowledge Center" }).first().click();
    await page
      .locator("div.rounded-lg", { hasText: docName })
      .getByTitle("Delete document")
      .click();
    await expect(page.getByText(/Document removed/i)).toBeVisible();

    // 10. Settings AI diagnostics + User Status Toggle + Logout
    await page.getByRole("link", { name: "Settings" }).first().click();
    await page.getByRole("button", { name: /Verify Live OpenAI/i }).click();
    await expect(
      page.getByText(/OPENAI_API_KEY is not set/i).first()
    ).toBeVisible();

    // Toggle operator status off and back on cleanly if present
    const opRow = page.locator("tr", {
      hasText: "nsatyasaichowdary1616@gmail.com",
    });
    if ((await opRow.count()) > 0) {
      await opRow.getByRole("button", { name: "Deactivate" }).click();
      await expect(opRow.getByRole("button", { name: "Activate" })).toBeVisible();
      await opRow.getByRole("button", { name: "Activate" }).click();
      await expect(
        opRow.getByRole("button", { name: "Deactivate" })
      ).toBeVisible();
    }

    // Sign out revokes token and returns to /login
    await page.getByRole("button", { name: "Sign Out" }).first().click();
    await expect(page).toHaveURL(/\/login/);

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
