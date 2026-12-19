import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../contexts/AuthContext";
import { ToastProvider } from "../contexts/ToastContext";
import { AgentsPage } from "../pages/AgentsPage";
import { WorkflowsPage } from "../pages/WorkflowsPage";
import { resolveOrchestrationNodes } from "../utils/orchestration";
import type { WorkflowRun } from "../types/api";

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
    login: vi.fn(),
    register: vi.fn(),
    me: vi.fn(),
    logout: vi.fn(),
    listAgents: vi.fn(),
    listWorkflows: vi.fn(),
    listApprovals: vi.fn(),
    cancelWorkflow: vi.fn(),
  },
}));

import { api, getStoredToken } from "../services/apiClient";

const ADMIN_USER = {
  id: "u1",
  email: "admin@forgeops.io",
  full_name: "ForgeOps Admin",
  role: "admin" as const,
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

function makeWorkflow(overrides: Partial<WorkflowRun>): WorkflowRun {
  return {
    id: "wf-1",
    request_id: "req-1",
    thread_id: "wf-thread-001",
    current_node: "reporting",
    status: "completed",
    step_count: 8,
    retry_count: 0,
    error_message: null,
    is_demo: false,
    started_by: "u1",
    started_at: "2026-12-17T10:00:00.000Z",
    completed_at: "2026-12-17T10:00:02.000Z",
    state_snapshot: {
      intake_result: {
        intent: "investigate_service_degradation",
        classified_category: "incident",
        classified_priority: "critical",
        target_service: "payments-api",
        summary: "Classified critical payments-api incident.",
      },
      investigation_result: {
        target_service: "payments-api",
        service_health: { status: "degraded", error_rate_pct: 4.8 },
        summary: "Investigated payments-api: degraded.",
      },
      knowledge_result: {
        answer_mode: "extractive_grounded",
        citations: [{ filename: "payments-runbook.txt", score: 0.9 }],
        summary: "Retrieved 1 runbook passage.",
      },
      policy_result: {
        verdict: "require_approval",
        risk_score: 0.85,
        reason: "Critical incident requires Human Approval Center authorization.",
        proposed_actions: [{ tool_name: "incident_ticket_create" }],
      },
      approval_result: {
        approval_id: "app-1",
        status: "approved",
        decided_by_email: "admin@forgeops.io",
      },
      execution_result: {
        actions_executed: [{ tool_name: "incident_ticket_create", status: "success" }],
        summary: "Executed 1 authorized tool action.",
      },
      verification_result: {
        verified: true,
        failed_actions: [],
        summary: "Verification passed.",
      },
      node_trace: [
        { step: 1, node: "intake", agent: "Intake Agent", status: "completed", summary: "Classified incident", timestamp: "2026-12-17T10:00:00.200Z" },
        { step: 2, node: "investigation", agent: "Investigation Agent", status: "completed", summary: "Checked health & logs", timestamp: "2026-12-17T10:00:00.600Z" },
        { step: 3, node: "knowledge", agent: "Knowledge Agent", status: "completed", summary: "Retrieved 1 citation", timestamp: "2026-12-17T10:00:00.900Z" },
        { step: 4, node: "policy", agent: "Policy Agent", status: "completed", summary: "Verdict=require_approval", timestamp: "2026-12-17T10:00:01.100Z" },
        { step: 5, node: "approval_gate", agent: "Human Approval Center", status: "completed", summary: "Decision=approved", timestamp: "2026-12-17T10:00:01.400Z" },
        { step: 6, node: "execution", agent: "Execution Agent", status: "completed", summary: "Ticket created", timestamp: "2026-12-17T10:00:01.700Z" },
        { step: 7, node: "verification", agent: "Verification Engine", status: "completed", summary: "Post check passed", timestamp: "2026-12-17T10:00:01.900Z" },
        { step: 8, node: "reporting", agent: "Reporting Agent", status: "completed", summary: "Compiled report", timestamp: "2026-12-17T10:00:02.000Z" },
      ],
    },
    final_report: {
      executive_summary: "Resolved critical payments-api incident cleanly.",
      root_cause_findings: "Stripe pool saturation.",
      recommendations: ["Drain saturated pods."],
    },
    ...overrides,
  };
}

describe("Orchestration Graph State Resolution & Multi-Agent UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getStoredToken).mockReturnValue("valid-jwt");
    vi.mocked(api.me).mockResolvedValue(ADMIN_USER);
    vi.mocked(api.listApprovals).mockResolvedValue([]);
    vi.mocked(api.listAgents).mockResolvedValue([
      { key: "intake", name: "Intake Agent", role: "Classify", description: "d", node_name: "intake", total_executions: 3, status: "active" },
      { key: "investigation", name: "Investigation Agent", role: "Investigate", description: "d", node_name: "investigation", total_executions: 3, status: "active" },
      { key: "knowledge", name: "Knowledge Agent", role: "RAG", description: "d", node_name: "knowledge", total_executions: 3, status: "active" },
      { key: "policy", name: "Policy Agent", role: "Policy", description: "d", node_name: "policy", total_executions: 3, status: "active" },
      { key: "execution", name: "Execution Agent", role: "Execute", description: "d", node_name: "execution", total_executions: 2, status: "active" },
      { key: "reporting", name: "Reporting Agent", role: "Report", description: "d", node_name: "reporting", total_executions: 2, status: "active" },
    ]);
  });

  it("accurately resolves terminal, awaiting-approval, cancelled, rejected, and failed workflow states", () => {
    const cancelledWf = makeWorkflow({
      id: "wf-cancel",
      thread_id: "wf-cancel-001",
      status: "cancelled",
      current_node: "approval_gate",
      state_snapshot: {
        node_trace: [
          { step: 1, node: "intake", agent: "Intake Agent", status: "completed", summary: "ok" },
          { step: 2, node: "investigation", agent: "Investigation Agent", status: "completed", summary: "ok" },
          { step: 3, node: "knowledge", agent: "Knowledge Agent", status: "completed", summary: "ok" },
          { step: 4, node: "policy", agent: "Policy Agent", status: "completed", summary: "require_approval" },
        ],
      },
      final_report: null,
    });
    const cancelledNodes = resolveOrchestrationNodes(cancelledWf);
    expect(cancelledNodes.intake.state).toBe("completed");
    expect(cancelledNodes.policy.state).toBe("completed");
    expect(cancelledNodes.approval_gate.state).toBe("cancelled");
    expect(cancelledNodes.execution.state).toBe("cancelled");
    expect(cancelledNodes.verification.state).toBe("cancelled");
    expect(cancelledNodes.reporting.state).toBe("cancelled");

    const autoApprovedWf = makeWorkflow({
      status: "completed",
      state_snapshot: {
        policy_result: { verdict: "auto_approve", risk_score: 0.2 },
        node_trace: [
          { step: 1, node: "intake", agent: "Intake Agent", status: "completed", summary: "ok" },
          { step: 2, node: "investigation", agent: "Investigation Agent", status: "completed", summary: "ok" },
          { step: 3, node: "knowledge", agent: "Knowledge Agent", status: "completed", summary: "ok" },
          { step: 4, node: "policy", agent: "Policy Agent", status: "completed", summary: "auto_approve" },
          { step: 5, node: "execution", agent: "Execution Agent", status: "completed", summary: "no writes" },
          { step: 6, node: "verification", agent: "Verification Engine", status: "completed", summary: "verified" },
          { step: 7, node: "reporting", agent: "Reporting Agent", status: "completed", summary: "done" },
        ],
      },
    });
    const autoNodes = resolveOrchestrationNodes(autoApprovedWf);
    expect(autoNodes.approval_gate.state).toBe("skipped");
    expect(autoNodes.execution.state).toBe("completed");
    expect(autoNodes.reporting.state).toBe("completed");

    const failedWf = makeWorkflow({
      status: "failed",
      current_node: "approval_gate",
      error_message: "Simulated ticket adapter error",
      state_snapshot: {
        node_trace: [
          { step: 1, node: "intake", agent: "Intake Agent", status: "completed", summary: "ok" },
          { step: 2, node: "investigation", agent: "Investigation Agent", status: "completed", summary: "ok" },
          { step: 3, node: "knowledge", agent: "Knowledge Agent", status: "completed", summary: "ok" },
          { step: 4, node: "policy", agent: "Policy Agent", status: "completed", summary: "ok" },
          { step: 5, node: "approval_gate", agent: "Human Approval Center", status: "completed", summary: "approved" },
        ],
      },
    });
    const failedNodes = resolveOrchestrationNodes(failedWf);
    expect(failedNodes.execution.state).toBe("failed");
    expect(failedNodes.execution.errorInfo).toBe("Simulated ticket adapter error");
    expect(failedNodes.verification.state).toBe("skipped");
    expect(failedNodes.reporting.state).toBe("skipped");

    const rejectedWf = makeWorkflow({
      status: "rejected",
      current_node: "reporting",
      state_snapshot: {
        policy_result: { verdict: "require_approval", risk_score: 0.85 },
        approval_result: { status: "rejected", decided_by_email: "approver@forgeops.io", comment: "Change freeze" },
        node_trace: [
          { step: 1, node: "intake", agent: "Intake Agent", status: "completed", summary: "ok" },
          { step: 2, node: "investigation", agent: "Investigation Agent", status: "completed", summary: "ok" },
          { step: 3, node: "knowledge", agent: "Knowledge Agent", status: "completed", summary: "ok" },
          { step: 4, node: "policy", agent: "Policy Agent", status: "completed", summary: "ok" },
          { step: 5, node: "approval_gate", agent: "Human Approval Center", status: "completed", summary: "Decision=rejected" },
          { step: 6, node: "reporting", agent: "Reporting Agent", status: "completed", summary: "Rejected report" },
        ],
      },
    });
    const rejectedNodes = resolveOrchestrationNodes(rejectedWf);
    expect(rejectedNodes.approval_gate.state).toBe("blocked");
    expect(rejectedNodes.execution.state).toBe("skipped");
    expect(rejectedNodes.reporting.state).toBe("completed");

    // Naive SQLite timestamp without Z must align with +00:00 trace timestamps cleanly
    const naiveTsWf = makeWorkflow({
      started_at: "2026-12-17T10:00:00",
      completed_at: "2026-12-17T10:00:02",
    });
    const naiveNodes = resolveOrchestrationNodes(naiveTsWf);
    expect(naiveNodes.intake.durationMs).toBe(200);
  });

  it("renders AgentsPage interactive orchestration canvas and updates details on node selection", async () => {
    const wfCompleted = makeWorkflow({ id: "wf-comp-1", thread_id: "wf-comp-001", status: "completed" });
    vi.mocked(api.listWorkflows).mockResolvedValue({
      items: [wfCompleted],
      total: 1,
      skip: 0,
      limit: 50,
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <AgentsPage />
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByText("Multi-Agent Orchestration Canvas")).toBeInTheDocument();
    expect(screen.getByTestId("agent-execution-timeline")).toBeInTheDocument();

    // Click Policy Agent node in orchestration canvas
    fireEvent.click(screen.getAllByTestId("agent-node-policy")[0]);
    const panel = screen.getByTestId("agent-details-panel");
    await waitFor(() => {
      expect(within(panel).getByRole("heading", { name: "Policy Agent" })).toBeInTheDocument();
      expect(within(panel).getAllByText("wf-comp-001").length).toBeGreaterThanOrEqual(1);
      expect(within(panel).getAllByText(/require_approval/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  it("renders WorkflowsPage accurate banners & cancels awaiting workflow without fake running/pending states", async () => {
    const wfAwaiting = makeWorkflow({
      id: "wf-wait-1",
      thread_id: "wf-wait-001",
      status: "awaiting_approval",
      current_node: "approval_gate",
      completed_at: null,
      state_snapshot: {
        policy_result: { verdict: "require_approval", risk_score: 0.85, reason: "Needs signoff" },
        node_trace: [
          { step: 1, node: "intake", agent: "Intake Agent", status: "completed", summary: "ok" },
          { step: 2, node: "investigation", agent: "Investigation Agent", status: "completed", summary: "ok" },
          { step: 3, node: "knowledge", agent: "Knowledge Agent", status: "completed", summary: "ok" },
          { step: 4, node: "policy", agent: "Policy Agent", status: "completed", summary: "ok" },
        ],
      },
      final_report: null,
    });
    const wfCancelled = makeWorkflow({
      ...wfAwaiting,
      id: "wf-wait-1",
      status: "cancelled",
    });

    vi.mocked(api.listWorkflows)
      .mockResolvedValueOnce({ items: [wfAwaiting], total: 1, skip: 0, limit: 50 })
      .mockResolvedValueOnce({ items: [wfCancelled], total: 1, skip: 0, limit: 50 });
    vi.mocked(api.cancelWorkflow).mockResolvedValue(wfCancelled);

    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <WorkflowsPage />
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByTestId("workflow-banner-awaiting")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cancel Workflow/i }));

    await waitFor(() => {
      expect(screen.getByTestId("workflow-banner-cancelled")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Cancel Workflow/i })).not.toBeInTheDocument();
    });
  });
});
