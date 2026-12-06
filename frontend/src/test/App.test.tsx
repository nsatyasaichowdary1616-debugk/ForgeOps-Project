import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import { AuthProvider } from "../contexts/AuthContext";
import { api } from "../services/apiClient";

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
      getDashboardSummary: vi.fn(),
      listApprovals: vi.fn(),
    },
  };
});

describe("ForgeOps Frontend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders login screen when unauthenticated and signs into Command Center", async () => {
    vi.mocked(api.login).mockResolvedValueOnce({
      access_token: "jwt-token-123",
      token_type: "bearer",
      expires_in_minutes: 60,
      user: {
        id: "u1",
        email: "admin@forgeops.io",
        full_name: "ForgeOps Admin",
        role: "admin",
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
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
      <AuthProvider>
        <MemoryRouter initialEntries={["/"]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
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

    await waitFor(() => {
      expect(screen.getByText("AI Command Center")).toBeInTheDocument();
    });

    // All primary navigation items are present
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

    expect(screen.getByText("Total Workflows")).toBeInTheDocument();
    expect(screen.getAllByText("Pending Approvals").length).toBeGreaterThanOrEqual(2);
  });
});
