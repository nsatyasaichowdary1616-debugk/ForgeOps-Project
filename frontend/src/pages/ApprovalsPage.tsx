import { useEffect, useState } from "react";
import {
  Check,
  CheckSquare,
  Clock,
  Lock,
  RefreshCw,
  Server,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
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

function getRiskTier(score: number): { label: string; style: string } {
  if (score >= 0.8) {
    return {
      label: "Critical Risk",
      style: "border-[#9F2B2B]/40 bg-[#9F2B2B]/[0.08] text-[#9F2B2B]",
    };
  }
  if (score >= 0.6) {
    return {
      label: "High Risk",
      style: "border-[#9A6B2F]/45 bg-[#9A6B2F]/12 text-[#7D5522]",
    };
  }
  if (score >= 0.35) {
    return {
      label: "Medium Risk",
      style: "border-[#18181B]/25 bg-[#EFEAE0] text-[#18181B]",
    };
  }
  return {
    label: "Low Risk",
    style: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  };
}

function getApprovalDisplayStatus(item: ApprovalRequest): {
  value: string;
  label: string;
} {
  if (item.status === "pending") {
    return { value: "awaiting_approval", label: "Pending Approval" };
  }
  if (item.status === "approved") {
    return { value: "approved", label: "Approved" };
  }
  if (item.status === "rejected") {
    return { value: "rejected", label: "Rejected" };
  }
  return { value: item.status, label: String(item.status).replace(/_/g, " ") };
}

function getWorkflowExecutionStatus(
  item: ApprovalRequest,
  wf: WorkflowRun | undefined,
  isBusy: boolean
): { value: string; label: string } | null {
  if (isBusy) {
    return { value: "executing", label: "Executing" };
  }
  if (!wf) {
    if (item.status === "pending") {
      return { value: "awaiting_approval", label: "Pending Approval" };
    }
    return null;
  }
  if (wf.status === "running") return { value: "executing", label: "Executing" };
  if (wf.status === "completed") return { value: "completed", label: "Completed" };
  if (wf.status === "failed") return { value: "failed", label: "Failed" };
  if (wf.status === "rejected") return { value: "rejected", label: "Rejected" };
  if (wf.status === "cancelled") return { value: "cancelled", label: "Cancelled" };
  if (wf.status === "awaiting_approval") {
    return { value: "awaiting_approval", label: "Pending Approval" };
  }
  return { value: wf.status, label: wf.status.replace(/_/g, " ") };
}

function extractAffectedResource(item: ApprovalRequest): string {
  const healthSvc = item.evidence?.service_health?.service;
  if (typeof healthSvc === "string" && healthSvc.trim()) return healthSvc;
  for (const tool of item.proposed_tools || []) {
    const svc = tool?.arguments?.service_name;
    if (typeof svc === "string" && svc.trim()) return svc;
  }
  return "enterprise-platform";
}

function extractAiRecommendation(item: ApprovalRequest): string {
  const notes = item.evidence?.service_health?.notes;
  const toolSummaries = (item.proposed_tools || [])
    .map((t) => t?.summary || t?.tool_name)
    .filter(Boolean);
  const topCitation = item.evidence?.knowledge_citations?.[0]?.filename;

  const parts: string[] = [];
  if (toolSummaries.length > 0) {
    parts.push(`Recommended actions: ${toolSummaries.join("; ")}.`);
  }
  if (typeof notes === "string" && notes.trim()) {
    parts.push(`Telemetry observation: ${notes}`);
  }
  if (typeof topCitation === "string" && topCitation.trim()) {
    parts.push(`Grounded runbook cited: ${topCitation}.`);
  }
  return (
    parts.join(" ") ||
    `Policy verdict '${item.policy_verdict}' recommends human sign-off before execution.`
  );
}

export function ApprovalsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canDecide = user?.role === "admin" || user?.role === "approver";

  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [workflowsById, setWorkflowsById] = useState<Record<string, WorkflowRun>>({});
  const [statusFilter, setStatusFilter] = useState("all");
  const [comments, setComments] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadApprovals = async (status: string, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [appList, wfRes] = await Promise.all([
        api.listApprovals(status),
        Promise.resolve(api.listWorkflows("all", signal))
          .then((res) => res ?? { items: [] as WorkflowRun[], total: 0, skip: 0, limit: 50 })
          .catch(() => ({ items: [] as WorkflowRun[], total: 0, skip: 0, limit: 50 })),
      ]);
      if (signal?.aborted) return;

      setApprovals(Array.isArray(appList) ? appList : []);
      const map: Record<string, WorkflowRun> = {};
      for (const wf of wfRes.items || []) {
        map[wf.id] = wf;
      }
      setWorkflowsById(map);
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      setError(err instanceof ApiError ? err.message : "Failed to load approvals.");
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadApprovals(statusFilter, controller.signal);
    return () => controller.abort();
  }, [statusFilter]);

  const handleDecision = async (id: string, approved: boolean) => {
    const comment = (comments[id] || "").trim();
    if (!approved && comment.length < 3) {
      setError("A rejection comment (at least 3 characters) is required.");
      return;
    }
    setBusyId(id);
    setError(null);
    try {
      if (approved) {
        await api.approveAction(id, comment);
        notify("Action approved and workflow resumed.", "success");
      } else {
        await api.rejectAction(id, comment);
        notify("Action rejected and workflow halted.", "info");
      }
      await loadApprovals(statusFilter);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Decision failed.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = approvals.filter((a) => a.status === "pending").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`HITL Governance · ${pendingCount} Pending Approval`}
        title="Human Approval Center"
        subtitle="Backend-enforced authorization gates for sensitive LangGraph workflows requiring human sign-off."
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={() => void loadApprovals(statusFilter)}
              className="flex items-center gap-1.5 rounded-lg border border-[#18181B]/14 bg-[#FCFBF7] px-3 py-2 text-xs font-medium text-[#18181B] transition hover:border-[#9A6B2F]/55 hover:bg-[#EFEAE0]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <select
              aria-label="Filter approvals"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-[#18181B]/16 bg-[#FCFBF7] px-3 py-2 text-xs text-[#18181B] outline-none focus:border-[#9A6B2F]"
            >
              <option value="all">All Decisions</option>
              <option value="pending">Pending Approval</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
        }
      />

      <ErrorBanner message={error} />

      {!canDecide && (
        <div className="flex items-start gap-2.5 rounded-lg border border-[#9A6B2F]/35 bg-[#F6F1E5] px-4 py-3 text-xs text-[#7D5522]">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#9A6B2F]" />
          <span>
            Read-only view: your current role (<strong className="font-mono">{user?.role}</strong>) cannot approve or reject workflows. Approver or Admin role is enforced strictly on the backend.
          </span>
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading approval queue..." />
      ) : approvals.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CheckSquare className="h-5 w-5" />}
            title="Approval Queue Empty"
            description="Sensitive high/critical AI workflows pause here for human sign-off before executing write tools."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {approvals.map((item) => {
            const linkedWf = workflowsById[item.workflow_run_id];
            const isBusy = busyId === item.id;
            const approvalBadge = getApprovalDisplayStatus(item);
            const wfBadge = getWorkflowExecutionStatus(item, linkedWf, isBusy);
            const riskTier = getRiskTier(item.risk_score);
            const affectedResource = extractAffectedResource(item);
            const recommendation = extractAiRecommendation(item);
            const proposedToolNames = (item.proposed_tools || [])
              .map((t) => t?.tool_name)
              .filter(Boolean);

            return (
              <Card key={item.id} className="p-5" data-testid={`approval-card-${item.id}`}>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#18181B]/10 pb-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ShieldAlert className="h-4 w-4 shrink-0 text-[#9A6B2F]" />
                      <span className="font-serif text-base font-semibold text-[#18181B]">
                        {item.proposed_action}
                      </span>
                      <DataOriginBadge isDemo={item.is_demo} />
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${riskTier.style}`}
                      >
                        {riskTier.label}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[#52525B]">
                      <span className="inline-flex items-center gap-1 font-mono font-medium text-[#7D5522]">
                        <Server className="h-3 w-3" />
                        Resource: {affectedResource}
                      </span>
                      {proposedToolNames.length > 0 && (
                        <span className="inline-flex items-center gap-1 font-mono text-[#18181B]">
                          <Wrench className="h-3 w-3 text-[#9A6B2F]" />
                          Tools: {proposedToolNames.join(", ")}
                        </span>
                      )}
                      {linkedWf && (
                        <span className="font-mono text-[#52525B]">
                          Thread: {linkedWf.thread_id}
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-[#18181B]">
                      <strong className="text-[#18181B]">Why approval is required: </strong>
                      {item.reason}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <StatusBadge value={approvalBadge.value} label={approvalBadge.label} />
                      {wfBadge && wfBadge.label !== approvalBadge.label && (
                        <StatusBadge value={wfBadge.value} label={wfBadge.label} />
                      )}
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-[11px] font-medium text-[#7D5522] tabular-nums">
                        Risk Score {item.risk_score.toFixed(2)}
                      </span>
                      <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-[#EFEAE0]">
                        <div
                          className={`h-full rounded-full ${
                            item.risk_score >= 0.8 ? "bg-[#9F2B2B]" : "bg-[#9A6B2F]"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.round(item.risk_score * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* AI Agent Recommendation Strip */}
                <div className="mt-4 rounded-lg border border-[#9A6B2F]/30 bg-[#F6F1E5] p-3.5 text-xs">
                  <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7D5522]">
                    <Sparkles className="h-3.5 w-3.5 text-[#9A6B2F]" />
                    AI Agent Recommendation
                  </div>
                  <p className="leading-relaxed text-[#18181B]">{recommendation}</p>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3.5 text-xs">
                    <h4 className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                      Investigation &amp; Policy Evidence
                    </h4>
                    <pre className="max-h-44 overflow-auto font-mono text-[11px] leading-relaxed text-[#18181B]">
                      {JSON.stringify(item.evidence, null, 2)}
                    </pre>
                  </div>

                  <div className="rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3.5 text-xs">
                    <h4 className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                      Decision &amp; Audit Record
                    </h4>
                    {item.status === "pending" ? (
                      canDecide ? (
                        <div className="space-y-3">
                          <input
                            value={comments[item.id] || ""}
                            onChange={(e) =>
                              setComments((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            placeholder="Authorization note (optional for approve, required if rejecting)..."
                            className="w-full rounded-lg border border-[#18181B]/16 bg-[#FCFBF7] px-3 py-2 text-xs text-[#18181B] outline-none focus:border-[#9A6B2F]"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleDecision(item.id, true)}
                              disabled={isBusy}
                              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2E6F5E] bg-[#2E6F5E] px-3 py-2 text-xs font-semibold text-[#FCFBF7] transition hover:bg-[#235749] disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {isBusy ? "Executing..." : "Approve & Resume"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDecision(item.id, false)}
                              disabled={isBusy}
                              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#9F2B2B]/40 bg-[#9F2B2B]/[0.07] px-3 py-2 text-xs font-semibold text-[#9F2B2B] transition hover:bg-[#9F2B2B]/14 disabled:opacity-50"
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[#52525B]">
                          Status: <strong className="text-[#18181B]">Pending Approval</strong> — awaiting Approver or Admin authorization.
                        </p>
                      )
                    ) : (
                      <div className="space-y-2 text-[#18181B]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#52525B]">Decided By:</span>
                          <span className="font-mono text-[#7D5522]">
                            {item.decided_by_email || "system"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#52525B]">Decision Time:</span>
                          <span className="inline-flex items-center gap-1 font-mono text-[#18181B] tabular-nums">
                            <Clock className="h-3 w-3 text-[#52525B]" />
                            {item.decided_at
                              ? new Date(item.decided_at).toLocaleString()
                              : "n/a"}
                          </span>
                        </div>
                        {linkedWf && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#52525B]">Workflow Result:</span>
                            <StatusBadge
                              value={wfBadge?.value || linkedWf.status}
                              label={wfBadge?.label || linkedWf.status}
                            />
                          </div>
                        )}
                        {item.decision_comment && (
                          <p className="mt-1 rounded border border-[#18181B]/10 bg-[#FCFBF7] p-2.5 text-[#18181B]">
                            “{item.decision_comment}”
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
