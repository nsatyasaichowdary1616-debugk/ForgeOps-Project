import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../contexts/AuthContext";
import { ToastProvider } from "../contexts/ToastContext";
import { ApprovalsPage } from "../pages/ApprovalsPage";
import type { ApprovalRequest, WorkflowRun } from "../types/api";

vi.mock("../services/apiClient", () => ({
  ApiError: class MockApiError extends Error {
    status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.status = status;
    }
  },
  getStoredToken: vi.fn(),
  setStoredToken: vi.fn(),
  api: {
    me: vi.fn(),
    listApprovals: vi.fn(),
    listWorkflows: vi.fn(),
    approveAction: vi.fn(),
    rejectAction: vi.fn(),
  },
}));

import { api, getStoredToken } from "../services/apiClient";

const OWNER_ADMIN = {
  id: "u1",
  email: "owner@forgeops.io",
  full_name: "Portfolio Owner",
  role: "admin" as const,
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const OPERATOR_USER = {
  ...OWNER_ADMIN,
  id: "u2",
  email: "op@forgeops.io",
  role: "operator" as const,
};

const PENDING_APPROVAL: ApprovalRequest = {
  id: "app-1",
  workflow_run_id: "wf-1",
  request_id: "req-1",
  proposed_action: "Create incident ticket for payments-api (critical)",
  proposed_tools: [
    {
      tool_name: "incident_ticket_create",
      summary: "Create incident ticket for payments-api (critical)",
      arguments: { service_name: "payments-api" },
    },
  ],
  reason: "Human authorization required: priority=critical, service_status=degraded.",
  evidence: {
    service_health: {
      service: "payments-api",
      status: "degraded",
      notes: "Elevated 502 upstream timeouts observed.",
    },
    knowledge_citations: [{ filename: "payments-api-runbook.txt", score: 0.91 }],
  },
  policy_verdict: "require_approval",
  risk_score: 0.85,
  status: "pending",
  decided_by: null,
  decided_by_email: null,
  decision_comment: null,
  decided_at: null,
  is_demo: false,
  created_at: "2026-12-17T10:00:00.000Z",
};

const LINKED_WF_AWAITING: WorkflowRun = {
  id: "wf-1",
  request_id: "req-1",
  thread_id: "wf-owner-001",
  current_node: "approval_gate",
  status: "awaiting_approval",
  state_snapshot: {},
  final_report: null,
  step_count: 4,
  retry_count: 0,
  error_message: null,
  is_demo: false,
  started_by: "u1",
  started_at: "2026-12-17T10:00:00.000Z",
  completed_at: null,
};

describe("ApprovalsPage Single-Owner Governance UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getStoredToken).mockReturnValue("valid-jwt");
  });

  it("displays structured risk, affected resource, AI recommendation, and allows owner to approve", async () => {
    vi.mocked(api.me).mockResolvedValue(OWNER_ADMIN);
    vi.mocked(api.listApprovals)
      .mockResolvedValueOnce([PENDING_APPROVAL])
      .mockResolvedValueOnce([
        {
          ...PENDING_APPROVAL,
          status: "approved",
          decided_by_email: "owner@forgeops.io",
          decision_comment: "Verified incident scope",
          decided_at: "2026-12-17T10:02:00.000Z",
        },
      ]);
    vi.mocked(api.listWorkflows)
      .mockResolvedValueOnce({ items: [LINKED_WF_AWAITING], total: 1, skip: 0, limit: 50 })
      .mockResolvedValueOnce({
        items: [{ ...LINKED_WF_AWAITING, status: "completed", current_node: "reporting" }],
        total: 1,
        skip: 0,
        limit: 50,
      });
    vi.mocked(api.approveAction).mockResolvedValue({
      ...PENDING_APPROVAL,
      status: "approved",
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <ApprovalsPage />
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByText("Critical Risk")).toBeInTheDocument();
    expect(screen.getByText(/Resource: payments-api/i)).toBeInTheDocument();
    expect(screen.getByText(/AI Agent Recommendation/i)).toBeInTheDocument();
    expect(screen.getAllByText(/payments-api-runbook.txt/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Pending Approval").length).toBeGreaterThanOrEqual(1);

    fireEvent.change(screen.getByPlaceholderText(/Authorization note/i), {
      target: { value: "Verified incident scope" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Approve & Resume/i }));

    await waitFor(() => {
      expect(api.approveAction).toHaveBeenCalledWith("app-1", "Verified incident scope");
      expect(screen.getByText("owner@forgeops.io")).toBeInTheDocument();
      expect(screen.getAllByText("Completed").length).toBeGreaterThanOrEqual(1);
    });
  });

  it("enforces read-only banner for operators with no Approve/Reject controls", async () => {
    vi.mocked(api.me).mockResolvedValue(OPERATOR_USER);
    vi.mocked(api.listApprovals).mockResolvedValue([PENDING_APPROVAL]);
    vi.mocked(api.listWorkflows).mockResolvedValue({
      items: [LINKED_WF_AWAITING],
      total: 1,
      skip: 0,
      limit: 50,
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <ApprovalsPage />
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    expect(
      await screen.findByText(/cannot approve or reject workflows/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve & Resume/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  });
});
