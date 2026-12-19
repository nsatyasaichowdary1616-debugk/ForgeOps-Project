import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  GitBranch,
  Info,
  ShieldAlert,
  Sparkles,
  Timer,
  XCircle,
} from "lucide-react";
import { OrchestrationCanvas } from "../components/OrchestrationCanvas";
import {
  Card,
  DataOriginBadge,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { api, ApiError } from "../services/apiClient";
import type { ApprovalRequest, WorkflowRun } from "../types/api";
import {
  ORCHESTRATION_NODES,
  formatDurationMs,
  getWorkflowDurationMs,
  resolveOrchestrationNodes,
} from "../utils/orchestration";

export function WorkflowsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canCancel = user?.role !== "viewer";

  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [approvalsByWf, setApprovalsByWf] = useState<Record<string, ApprovalRequest>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedStageKey, setSelectedStageKey] = useState<string>("intake");
  const [statusFilter, setStatusFilter] = useState("all");
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadWorkflows = async (status: string, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [wfRes, appRes] = await Promise.all([
        api.listWorkflows(status, signal),
        Promise.resolve(api.listApprovals())
          .then((res) => (Array.isArray(res) ? res : ([] as ApprovalRequest[])))
          .catch(() => [] as ApprovalRequest[]),
      ]);
      if (signal?.aborted) return;

      const list = wfRes.items || [];
      setRuns(list);

      const appMap: Record<string, ApprovalRequest> = {};
      for (const a of appRes) {
        if (!appMap[a.workflow_run_id]) {
          appMap[a.workflow_run_id] = a;
        }
      }
      setApprovalsByWf(appMap);

      if (list.length > 0) {
        setSelectedId((prev) => {
          const match = prev ? list.find((r) => r.id === prev) : null;
          const active = match || list[0];
          setSelectedStageKey(active.current_node || "intake");
          return active.id;
        });
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      setError(err instanceof ApiError ? err.message : "Failed to load workflows.");
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadWorkflows(statusFilter, controller.signal);
    return () => controller.abort();
  }, [statusFilter]);

  const handleCancelWorkflow = async (wf: WorkflowRun) => {
    setCancellingId(wf.id);
    setError(null);
    try {
      const updated = await api.cancelWorkflow(wf.id, "Cancelled from Workflows console");
      notify(`Cancelled workflow ${updated.thread_id}`, "info");
      await loadWorkflows(statusFilter);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to cancel workflow.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setCancellingId(null);
    }
  };

  const selected = useMemo(
    () => runs.find((r) => r.id === selectedId) || null,
    [runs, selectedId]
  );

  const selectedApproval = selected ? approvalsByWf[selected.id] || null : null;

  const nodesByKey = useMemo(
    () => resolveOrchestrationNodes(selected, selectedApproval),
    [selected, selectedApproval]
  );

  const failedStage = useMemo(
    () =>
      Object.values(nodesByKey).find((n) => n.state === "failed" || n.state === "blocked") ||
      null,
    [nodesByKey]
  );

  const selectedStageInfo =
    nodesByKey[selectedStageKey] || nodesByKey[ORCHESTRATION_NODES[0].key];

  const wfDurationMs = getWorkflowDurationMs(selected);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Stateful Orchestration"
        title="LangGraph Workflows"
        subtitle="Inspect persistent execution checkpoints, visual 8-stage StateGraph transitions, HITL gates, cancellation states, and operational reports."
        actions={
          <select
            aria-label="Filter workflow status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#18181B]/16 bg-[#FCFBF7] px-3 py-2 text-xs text-[#18181B] outline-none focus:border-[#9A6B2F]"
          >
            <option value="all">All Statuses</option>
            <option value="awaiting_approval">Awaiting Approval</option>
            <option value="running">Running</option>
            <option value="completed">Completed</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
            <option value="failed">Failed</option>
          </select>
        }
      />

      <ErrorBanner message={error} />

      {/* Visual Progression Guide (Intake -> Reporting) */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-[#18181B]">
            <Info className="h-4 w-4 text-[#9A6B2F]" />
            How ForgeOps Workflows Progress (Intake → Reporting)
          </div>
          <span className="font-mono text-[10px] text-[#52525B]">
            Backed by SQLAlchemyCheckpointSaver
          </span>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#18181B]">
          <span className="rounded border border-[#18181B]/12 bg-[#F6F3EC] px-2 py-0.5 font-mono">
            1–3 Analysis (Intake → Investigation → Knowledge)
          </span>
          <ArrowRight className="h-3 w-3 text-[#9A6B2F]" />
          <span className="rounded border border-[#18181B]/12 bg-[#F6F3EC] px-2 py-0.5 font-mono">
            4. Policy Gate
          </span>
          <ArrowRight className="h-3 w-3 text-[#9A6B2F]" />
          <span className="rounded border border-[#9A6B2F]/35 bg-[#F6F1E5] px-2 py-0.5 font-mono text-[#7D5522]">
            5. HITL Approval (or Auto-Approve / Deny branch)
          </span>
          <ArrowRight className="h-3 w-3 text-[#2E6F5E]" />
          <span className="rounded border border-[#18181B]/12 bg-[#F6F3EC] px-2 py-0.5 font-mono">
            6–8 Action (Execution → Verification → Reporting)
          </span>
        </div>
      </Card>

      {loading ? (
        <LoadingState label="Loading LangGraph workflow runs..." />
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left Panel: Workflow Selector List */}
          <Card className="divide-y divide-[#18181B]/10 overflow-hidden xl:col-span-4">
            <div className="flex items-center justify-between bg-[#EFEAE0]/70 px-4 py-3 text-xs font-semibold text-[#18181B]">
              <span>Workflow Runs ({runs.length})</span>
              <span className="font-mono text-[10px] text-[#52525B]">
                {statusFilter === "all" ? "ALL" : statusFilter.toUpperCase()}
              </span>
            </div>
            {runs.length === 0 ? (
              <EmptyState
                icon={<GitBranch className="h-5 w-5" />}
                title="No workflow runs"
                description="Trigger Run AI from Operational Requests to trace LangGraph node transitions."
              />
            ) : (
              <div className="max-h-[780px] divide-y divide-[#18181B]/8 overflow-y-auto">
                {runs.map((wf) => (
                  <button
                    key={wf.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(wf.id);
                      setSelectedStageKey(wf.current_node || "intake");
                    }}
                    className={`block w-full p-4 text-left transition-colors hover:bg-[#EFEAE0]/45 ${
                      selected?.id === wf.id ? "bg-[#F6F1E5]" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-mono text-xs font-medium text-[#7D5522]">
                        <GitBranch className="h-3.5 w-3.5 text-[#9A6B2F]" />
                        {wf.thread_id}
                      </span>
                      <DataOriginBadge isDemo={wf.is_demo} />
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <StatusBadge value={wf.status} />
                      <span className="font-mono text-[11px] text-[#52525B] tabular-nums">
                        {wf.step_count} steps ·{" "}
                        {wf.status === "cancelled"
                          ? `halted @ ${wf.current_node}`
                          : wf.status === "failed"
                            ? `failed @ ${wf.current_node}`
                            : wf.current_node}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Card>

          {/* Right Panel: Workflow Graph & Execution History Inspector */}
          <Card className="p-6 xl:col-span-8">
            {!selected ? (
              <EmptyState
                icon={<GitBranch className="h-5 w-5" />}
                title="Workflow Graph Inspector"
                description="Select a workflow run on the left to inspect its 8-stage LangGraph progression and trace history."
              />
            ) : (
              <div className="space-y-6">
                {/* Run Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#18181B]/10 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-mono text-sm font-semibold text-[#7D5522]">
                        {selected.thread_id}
                      </p>
                      <DataOriginBadge isDemo={selected.is_demo} />
                      <StatusBadge value={selected.status} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-[#52525B]">
                      <span>Started {new Date(selected.started_at).toLocaleString()}</span>
                      {selected.completed_at && (
                        <span>
                          · Finished {new Date(selected.completed_at).toLocaleString()}
                        </span>
                      )}
                      {wfDurationMs !== null && (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#18181B] tabular-nums">
                          <Timer className="h-3 w-3 text-[#9A6B2F]" />
                          {formatDurationMs(wfDurationMs)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {canCancel &&
                      (selected.status === "awaiting_approval" ||
                        selected.status === "running") && (
                        <button
                          type="button"
                          onClick={() => void handleCancelWorkflow(selected)}
                          disabled={cancellingId === selected.id}
                          className="flex items-center gap-1.5 rounded-lg border border-[#9F2B2B]/40 bg-[#9F2B2B]/[0.07] px-3 py-1.5 text-xs font-medium text-[#9F2B2B] transition hover:bg-[#9F2B2B]/14 disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          {cancellingId === selected.id
                            ? "Cancelling..."
                            : "Cancel Workflow"}
                        </button>
                      )}
                  </div>
                </div>

                {/* Accurate Lifecycle Status Banner */}
                {selected.status === "awaiting_approval" && (
                  <div
                    data-testid="workflow-banner-awaiting"
                    className="flex items-start gap-2.5 rounded-lg border border-[#9A6B2F]/35 bg-[#F6F1E5] p-3.5 text-xs text-[#7D5522]"
                  >
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#9A6B2F]" />
                    <span>
                      <strong>Awaiting Human Approval:</strong> Workflow checkpoint paused cleanly at{" "}
                      <strong>Approval Gate</strong>. Execution, verification, and reporting remain queued pending Approver or Admin authorization.
                    </span>
                  </div>
                )}

                {selected.status === "cancelled" && (
                  <div
                    data-testid="workflow-banner-cancelled"
                    className="flex items-start gap-2.5 rounded-lg border border-[#9F2B2B]/35 bg-[#9F2B2B]/[0.06] p-3.5 text-xs text-[#7F1D1D]"
                  >
                    <Ban className="mt-0.5 h-4 w-4 shrink-0 text-[#9F2B2B]" />
                    <span>
                      <strong>Workflow Cancelled (Terminal):</strong> Halted cleanly at stage{" "}
                      <span className="font-mono font-semibold text-[#9F2B2B]">{selected.current_node}</span>. Downstream stages were terminated and are not running or pending.
                    </span>
                  </div>
                )}

                {selected.status === "failed" && (
                  <div
                    data-testid="workflow-banner-failed"
                    className="flex items-start gap-2.5 rounded-lg border border-[#9F2B2B]/40 bg-[#9F2B2B]/[0.07] p-3.5 text-xs text-[#7F1D1D]"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#9F2B2B]" />
                    <div>
                      <p>
                        <strong>Workflow Failed</strong> at{" "}
                        <span className="font-mono font-semibold text-[#9F2B2B]">
                          {failedStage?.spec.name || selected.current_node}
                        </span>
                        . Downstream stages were halted.
                      </p>
                      {selected.error_message && (
                        <p className="mt-1 font-mono text-[11px] text-[#9F2B2B]">
                          Error: {selected.error_message}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {selected.status === "rejected" && (
                  <div
                    data-testid="workflow-banner-rejected"
                    className="flex items-start gap-2.5 rounded-lg border border-[#9F2B2B]/35 bg-[#9F2B2B]/[0.06] p-3.5 text-xs text-[#7F1D1D]"
                  >
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#9F2B2B]" />
                    <span>
                      <strong>Workflow Rejected / Denied:</strong>{" "}
                      {failedStage?.reason ||
                        "Blocked by Policy Agent or Human Approval Gate; write execution was skipped."}
                    </span>
                  </div>
                )}

                {selected.status === "completed" && (
                  <div
                    data-testid="workflow-banner-completed"
                    className="flex items-start gap-2.5 rounded-lg border border-[#2E6F5E]/35 bg-[#2E6F5E]/10 p-3.5 text-xs text-[#1D4E42]"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2E6F5E]" />
                    <span>
                      <strong>Workflow Completed (Terminal):</strong> Reached final reporting stage cleanly with persistent operational audit trail.
                    </span>
                  </div>
                )}

                {/* Visual Connected 8-Stage Orchestration Graph */}
                <OrchestrationCanvas
                  workflow={selected}
                  nodesByKey={nodesByKey}
                  selectedNodeKey={selectedStageKey}
                  onSelectNode={setSelectedStageKey}
                  title="LangGraph StateGraph Pipeline"
                  subtitle="Click any stage node to inspect stage inputs, outputs, and trace summary."
                />

                {/* Selected Stage Brief Details */}
                {selectedStageInfo && (
                  <div className="rounded-xl border border-[#18181B]/12 bg-[#F6F3EC] p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#18181B]/10 pb-2.5">
                      <div>
                        <span className="font-mono text-[10px] uppercase text-[#9A6B2F]">
                          Selected Stage {selectedStageInfo.spec.stage}
                        </span>
                        <h3 className="font-serif text-sm font-semibold text-[#18181B]">
                          {selectedStageInfo.spec.name}
                        </h3>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-[#52525B] tabular-nums">
                          Duration: {formatDurationMs(selectedStageInfo.durationMs)}
                        </span>
                        <StatusBadge value={selectedStageInfo.state} />
                      </div>
                    </div>
                    <p className="mt-2.5 leading-relaxed text-[#18181B]">
                      {selectedStageInfo.traceStep?.summary || selectedStageInfo.reason}
                    </p>
                  </div>
                )}

                {/* Execution History & Trace */}
                <div>
                  <h3 className="mb-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                    Stage Execution History
                  </h3>
                  {Array.isArray(selected.state_snapshot?.node_trace) &&
                  selected.state_snapshot.node_trace.length > 0 ? (
                    <div className="space-y-2.5">
                      {selected.state_snapshot.node_trace.map((step: any, idx: number) => (
                        <div
                          key={idx}
                          className="flex items-start gap-3 rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3.5 text-xs"
                        >
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#9A6B2F]/35 bg-[#FCFBF7] font-mono text-[10px] font-semibold text-[#7D5522] tabular-nums">
                            {step.step}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-[#18181B]">
                                {step.agent}{" "}
                                <span className="font-mono text-[11px] font-normal text-[#52525B]">
                                  ({step.node})
                                </span>
                              </span>
                              <StatusBadge value={step.status} />
                            </div>
                            <p className="mt-1 leading-relaxed text-[#52525B]">
                              {step.summary}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3.5 text-xs text-[#52525B]">
                      Policy Verdict:{" "}
                      <span className="font-mono text-[#18181B]">
                        {selected.state_snapshot?.policy_result?.verdict || "n/a"}
                      </span>
                      {selectedApproval && (
                        <span className="ml-3">
                          · Approval Status:{" "}
                          <span className="font-mono text-[#18181B]">
                            {selectedApproval.status}
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Structured Operational Report */}
                {selected.final_report && (
                  <div className="rounded-xl border border-[#2E6F5E]/35 bg-[#2E6F5E]/[0.07] p-4 text-xs">
                    <h3 className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#2E6F5E]">
                      <Sparkles className="h-3.5 w-3.5" />
                      Reporting Agent — Structured Operational Report
                    </h3>
                    <p className="font-medium leading-relaxed text-[#18181B]">
                      {selected.final_report.executive_summary}
                    </p>
                    {selected.final_report.root_cause_findings && (
                      <p className="mt-2 leading-relaxed text-[#52525B]">
                        <strong className="text-[#18181B]">Findings: </strong>
                        {selected.final_report.root_cause_findings}
                      </p>
                    )}
                    {Array.isArray(selected.final_report.recommendations) && (
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-[#52525B]">
                        {selected.final_report.recommendations.map(
                          (rec: string, i: number) => (
                            <li key={i}>{rec}</li>
                          )
                        )}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
