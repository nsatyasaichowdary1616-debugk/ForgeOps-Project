import { useEffect, useState } from "react";
import {
  Check,
  CheckSquare,
  Lock,
  RefreshCw,
  ShieldAlert,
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
import type { ApprovalRequest } from "../types/api";

export function ApprovalsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canDecide = user?.role === "admin" || user?.role === "approver";

  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [comments, setComments] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadApprovals = async (status: string) => {
    setLoading(true);
    setError(null);
    try {
      setApprovals(await api.listApprovals(status));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load approvals.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadApprovals(statusFilter);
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
    <div>
      <PageHeader
        eyebrow={`HITL Governance · ${pendingCount} Pending`}
        title="Human Approval Center"
        subtitle="Backend-enforced authorization gates for sensitive LangGraph workflows requiring human oversight."
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={() => void loadApprovals(statusFilter)}
              className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0C1220] px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-blue-500/35 hover:text-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-white/[0.08] bg-[#0C1220] px-3 py-2 text-xs text-slate-200"
            >
              <option value="all">All Decisions</option>
              <option value="pending">Pending Only</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
        }
      />

      <ErrorBanner message={error} />

      {!canDecide && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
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
          {approvals.map((item) => (
            <Card key={item.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.06] pb-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
                    <span className="text-sm font-semibold text-slate-100">
                      {item.proposed_action}
                    </span>
                    <DataOriginBadge isDemo={item.is_demo} />
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                    {item.reason}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="font-mono text-xs text-amber-300">
                      Risk {item.risk_score}
                    </span>
                    <div className="mt-1 h-1.5 w-20 overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className={`h-full rounded-full ${
                          item.risk_score >= 0.8 ? "bg-rose-400" : "bg-amber-400"
                        }`}
                        style={{ width: `${Math.min(100, Math.round(item.risk_score * 100))}%` }}
                      />
                    </div>
                  </div>
                  <StatusBadge value={item.status} />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-white/[0.07] bg-[#060911]/90 p-3.5 text-xs">
                  <h4 className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Investigation & Policy Evidence
                  </h4>
                  <pre className="max-h-44 overflow-auto font-mono text-[11px] leading-relaxed text-slate-300">
                    {JSON.stringify(item.evidence, null, 2)}
                  </pre>
                </div>

                <div className="rounded-xl border border-white/[0.07] bg-[#060911]/90 p-3.5 text-xs">
                  <h4 className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Decision & Audit Record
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
                          placeholder="Authorization note (required if rejecting)..."
                          className="w-full rounded-xl border border-white/[0.08] bg-[#0C1220] px-3 py-2 text-xs text-slate-100 outline-none focus:border-blue-500/60"
                        />
                        <div className="flex gap-2">
                          <button
                            onClick={() => void handleDecision(item.id, true)}
                            disabled={busyId === item.id}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve & Resume
                          </button>
                          <button
                            onClick={() => void handleDecision(item.id, false)}
                            disabled={busyId === item.id}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-500">
                        Awaiting Approver or Admin authorization.
                      </p>
                    )
                  ) : (
                    <div className="space-y-1.5 text-slate-300">
                      <p>
                        Decided by:{" "}
                        <span className="font-mono text-blue-300">
                          {item.decided_by_email}
                        </span>
                      </p>
                      <p>
                        Timestamp:{" "}
                        <span className="font-mono text-slate-400">
                          {item.decided_at
                            ? new Date(item.decided_at).toLocaleString()
                            : "n/a"}
                        </span>
                      </p>
                      {item.decision_comment && (
                        <p className="mt-1 rounded-lg border border-white/[0.06] bg-white/[0.03] p-2 text-slate-200">
                          “{item.decision_comment}”
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
