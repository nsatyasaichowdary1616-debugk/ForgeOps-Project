import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import { AuthProvider } from "../contexts/AuthContext";
import { ToastProvider } from "../contexts/ToastContext";
import { RequestsPage } from "../pages/RequestsPage";
import { SettingsPage } from "../pages/SettingsPage";
import { api, getStoredToken } from "../services/apiClient";

vi.mock("../services/apiClient", async () => {
  const actual = await vi.importActual<typeof import("../services/apiClient")>(
    "../services/apiClient"
  );
  return {
    ...actual,
    getStoredToken: vi.fn(() => null),
    setStoredToken: vi.fn(),
    api: {
      ...actual.api,
      me: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(async () => ({ status: "logged_out" })),
      getDashboardSummary: vi.fn(),
      listRequests: vi.fn(),
      updateRequest: vi.fn(),
      listUsers: vi.fn(),
      updateUserStatus: vi.fn(),
      getAiHealth: vi.fn(),
      verifyAiConnectivity: vi.fn(),
      listApprovals: vi.fn(),
    },
  };
});

const ADMIN_USER = {
  id: "u1",
  email: "admin@forgeops.io",
  full_name: "ForgeOps Admin",
  role: "admin" as const,
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

describe("ForgeOps Frontend Phase 3", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getStoredToken).mockReturnValue(null);
  });

  it("renders lazy login screen when unauthenticated and signs into Command Center", async () => {
    vi.mocked(api.login).mockResolvedValueOnce({
      access_token: "jwt-token-123",
      token_type: "bearer",
      expires_in_minutes: 60,
      user: ADMIN_USER,
    });
    vi.mocked(api.getDashboardSummary).mockResolvedValueOnce({
      data_scope: "all",
      kpis: {
        total_workflows: 4,
        active_workflows: 1,
        completed_workflows: 2,
        failed_workflows: 0,
        rejected_workflows: 1,
        pending_approvals: 1,
        total_requests: 4,
        live_workflow_count: 1,
        demo_workflow_count: 3,
      },
      agent_activity: [
        {
          key: "intake",
          name: "Intake Agent",
          role: "Classification",
          description: "Classifies requests",
          node_name: "intake",
          total_executions: 4,
          status: "active",
        },
      ],
      workflow_timeline: [],
      pending_approval_items: [],
      recent_incidents: [],
      execution_metrics: {
        total_tool_executions: 6,
        successful_executions: 6,
        failed_executions: 0,
        success_rate_pct: 100,
        avg_duration_ms: 12.4,
        total_retries: 0,
      },
      system_health: {
        database: "connected",
        operations_adapter: "simulated",
        overall_service_status: "degraded",
        healthy_services: 3,
        degraded_services: 2,
        ai_mode: "deterministic_fallback",
        services: [],
      },
      recent_activity: [],
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter
            initialEntries={["/"]}
            future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
          >
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByText(/FORGEOPS/i)).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("admin@forgeops.io"), {
      target: { value: "admin@forgeops.io" },
    });
    fireEvent.change(screen.getByPlaceholderText("••••••••"), {
      target: { value: "StrongPassword123!" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Sign In to Command Center/i })
    );

    await waitFor(
      () => {
        expect(screen.getByText("AI Command Center")).toBeInTheDocument();
      },
      { timeout: 5000 }
    );

    for (const label of [
      "Command Center",
      "Requests",
      "Workflows",
      "AI Agents",
      "Knowledge Center",
      "Approvals",
      "Integrations",
      "Observability",
      "Audit Logs",
      "Settings",
    ]) {
      expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(1);
    }
  });

  it("supports editing and cancelling submitted requests", async () => {
    vi.mocked(getStoredToken).mockReturnValue("valid-jwt");
    vi.mocked(api.me).mockResolvedValue(ADMIN_USER);

    const reqItem = {
      id: "req-1",
      request_code: "REQ-20261206-0001",
      title: "Latency spike on payments-api",
      description: "Observed elevated p95 latency on payments-api.",
      category: "incident" as const,
      priority: "medium" as const,
      status: "submitted" as const,
      target_service: "payments-api",
      ai_summary: null,
      workflow_history: [],
      is_demo: false,
      submitted_by: "u1",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    vi.mocked(api.listRequests).mockResolvedValue({
      items: [reqItem],
      total: 1,
      skip: 0,
      limit: 50,
    });
    vi.mocked(api.updateRequest).mockResolvedValue({
      ...reqItem,
      priority: "critical",
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <RequestsPage />
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByText("REQ-20261206-0001")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Edit request"));
    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(api.updateRequest).toHaveBeenCalledWith("req-1", {
        category: "incident",
        priority: "medium",
        target_service: "payments-api",
      });
    });

    fireEvent.click(screen.getByTitle("Cancel request"));
    fireEvent.click(screen.getByRole("button", { name: /Confirm Cancel/i }));

    await waitFor(() => {
      expect(api.updateRequest).toHaveBeenCalledWith("req-1", {
        cancel: true,
        reason: "Cancelled by requester.",
      });
    });
  });

  it("supports admin user status toggling and AI connectivity check in Settings", async () => {
    vi.mocked(getStoredToken).mockReturnValue("valid-jwt");
    vi.mocked(api.me).mockResolvedValue(ADMIN_USER);
    vi.mocked(api.getAiHealth).mockResolvedValue({
      openai_configured: false,
      ai_mode: "deterministic_fallback",
      strict_mode: false,
      chat_model: "gpt-4o-mini",
      embedding_model: "text-embedding-3-small",
      base_url: "https://api.openai.com/v1",
    });
    vi.mocked(api.verifyAiConnectivity).mockResolvedValue({
      status: "not_configured",
      llm_ok: false,
      embeddings_ok: false,
      detail: "OPENAI_API_KEY is not set",
    });

    const otherUser = {
      ...ADMIN_USER,
      id: "u2",
      email: "op@forgeops.io",
      full_name: "Alex Operator",
      role: "operator" as const,
      is_active: true,
    };
    vi.mocked(api.listUsers).mockResolvedValue([ADMIN_USER, otherUser]);
    vi.mocked(api.updateUserStatus).mockResolvedValue({
      ...otherUser,
      is_active: false,
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <SettingsPage />
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByText("op@forgeops.io")).toBeInTheDocument();
    const deactivateButtons = screen.getAllByRole("button", {
      name: "Deactivate",
    });
    // Button for u2 (index 1; u1 is self and disabled)
    fireEvent.click(deactivateButtons[1]);

    await waitFor(() => {
      expect(api.updateUserStatus).toHaveBeenCalledWith("u2", false);
    });

    fireEvent.click(screen.getByRole("button", { name: /Verify Live OpenAI/i }));
    await waitFor(() => {
      expect(api.verifyAiConnectivity).toHaveBeenCalled();
    });
  });
});
