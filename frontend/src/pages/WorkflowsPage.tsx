import { useEffect, useState } from "react";
import {
  Ban,
  CheckCircle2,
  Clock,
  GitBranch,
  ShieldAlert,
  Sparkles,
  XCircle,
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
import type { WorkflowRun } from "../types/api";

const GRAPH_PIPELINE = [
  { key: "intake", label: "Intake" },
  { key: "investigation", label: "Investigation" },
  { key: "knowledge", label: "Knowledge" },
  { key: "policy", label: "Policy" },
  { key: "approval_gate", label: "Approval Gate" },
  { key: "execution", label: "Execution" },
  { key: "verification", label: "Verification" },
  { key: "reporting", label: "Reporting" },
];

type NodeVisualState = "completed" | "paused" | "blocked" | "pending";

function resolveNodeState(wf: WorkflowRun, nodeKey: string): NodeVisualState {
  const trace: any[] = Array.isArray(wf.state_snapshot?.node_trace)
    ? wf.state_snapshot.node_trace
    : [];
  const traced = trace.find((t) => t.node === nodeKey);
  if (traced) {
    if (traced.status === "failed") return "blocked";
    return "completed";
  }
  if (wf.status === "awaiting_approval" && nodeKey === "approval_gate") {
    return "paused";
  }
  if (wf.status === "rejected" || wf.status === "cancelled" || wf.status === "failed") {
    if (wf.current_node === nodeKey) return "blocked";
  }
  return "pending";
}

export function WorkflowsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canCancel = user?.role !== "viewer";
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [selected, setSelected] = useState<WorkflowRun | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadWorkflows = async (status: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listWorkflows(status);
      setRuns(res.items);
      if (res.items.length > 0) {
        setSelected((prev) =>
          prev ? res.items.find((r) => r.id === prev.id) || res.items[0] : res.items[0]
        );
      } else {
        setSelected(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load workflows.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWorkflows(statusFilter);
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

  return (
    <div>
      <PageHeader
        eyebrow="Stateful Orchestration"
        title="LangGraph Workflows"
        subtitle="Inspect persistent execution checkpoints, visual graph node progression, HITL gates, and final operational reports."
        actions={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-white/[0.08] bg-[#0C1220] px-3 py-2 text-xs text-slate-200"
          >
            <option value="all">All Statuses</option>
            <option value="awaiting_approval">Awaiting Approval</option>
            <option value="completed">Completed</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
            <option value="failed">Failed</option>
          </select>
        }
      />

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState label="Loading LangGraph workflow runs..." />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="divide-y divide-white/[0.06] overflow-hidden">
            {runs.length === 0 ? (
              <EmptyState
                icon={<GitBranch className="h-5 w-5" />}
                title="No workflow runs"
                description="Trigger Run AI from Operational Requests to trace LangGraph node transitions."
              />
            ) : (
              runs.map((wf) => (
                <button
                  key={wf.id}
                  onClick={() => setSelected(wf)}
                  className={`block w-full p-4 text-left transition-colors hover:bg-white/[0.04] ${
                    selected?.id === wf.id ? "bg-blue-500/[0.09]" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-mono text-xs text-blue-300">
                      <GitBranch className="h-3.5 w-3.5" />
                      {wf.thread_id}
                    </span>
                    <DataOriginBadge isDemo={wf.is_demo} />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <StatusBadge value={wf.status} />
                    <span className="font-mono text-[11px] text-slate-500">
                      {wf.step_count} steps · {wf.current_node}
                    </span>
                  </div>
                </button>
              ))
            )}
          </Card>

          <Card className="p-6 lg:col-span-2">
            {!selected ? (
              <EmptyState
                icon={<GitBranch className="h-5 w-5" />}
                title="Workflow Graph Inspector"
                description="Select a workflow run on the left to inspect its 8-node LangGraph execution trace."
              />
            ) : (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
                  <div>
                    <p className="font-mono text-xs font-semibold text-blue-300">
                      {selected.thread_id}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Started {new Date(selected.started_at).toLocaleString()}
                      {selected.completed_at
                        ? ` · Finished ${new Date(selected.completed_at).toLocaleString()}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <DataOriginBadge isDemo={selected.is_demo} />
                    <StatusBadge value={selected.status} />
                    {canCancel &&
                      (selected.status === "awaiting_approval" ||
                        selected.status === "running") && (
                        <button
                          onClick={() => void handleCancelWorkflow(selected)}
                          disabled={cancellingId === selected.id}
                          className="flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/12 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          {cancellingId === selected.id
                            ? "Cancelling..."
                            : "Cancel Workflow"}
                        </button>
                      )}
                  </div>
                </div>

                {/* Visual 8-Node LangGraph Pipeline */}
                <div>
                  <h3 className="mb-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    LangGraph StateGraph Pipeline
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {GRAPH_PIPELINE.map((node, i) => {
                      const st = resolveNodeState(selected, node.key);
                      const cardCls =
                        st === "completed"
                          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                          : st === "paused"
                            ? "border-amber-500/45 bg-amber-500/12 text-amber-200"
                            : st === "blocked"
                              ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                              : "border-white/[0.06] bg-[#060911]/80 text-slate-500";
                      const Icon =
                        st === "completed"
                          ? CheckCircle2
                          : st === "paused"
                            ? Clock
                            : st === "blocked"
                              ? XCircle
                              : GitBranch;
                      return (
                        <div
                          key={node.key}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition ${cardCls}`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <div className="min-w-0">
                            <div className="truncate font-medium">
                              {i + 1}. {node.label}
                            </div>
                            <div className="font-mono text-[10px] uppercase opacity-75">
                              {st}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {selected.status === "awaiting_approval" && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <span>
                      Workflow interrupted at <strong>Approval Gate</strong>. Execution will remain halted until an Approver or Admin authorizes the action in the Human Approval Center.
                    </span>
                  </div>
                )}

                {/* Node Execution Trace */}
                <div>
                  <h3 className="mb-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Node Execution Trace
                  </h3>
                  {Array.isArray(selected.state_snapshot?.node_trace) &&
                  selected.state_snapshot.node_trace.length > 0 ? (
                    <div className="space-y-2.5">
                      {selected.state_snapshot.node_trace.map(
                        (step: any, idx: number) => (
                          <div
                            key={idx}
                            className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-[#060911]/85 p-3.5 text-xs"
                          >
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-blue-500/30 bg-blue-500/15 font-mono text-[10px] font-semibold text-blue-300">
                              {step.step}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-slate-100">
                                  {step.agent}{" "}
                                  <span className="font-mono text-[11px] font-normal text-slate-500">
                                    ({step.node})
                                  </span>
                                </span>
                                <StatusBadge value={step.status} />
                              </div>
                              <p className="mt-1 leading-relaxed text-slate-400">
                                {step.summary}
                              </p>
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Policy Verdict:{" "}
                      <span className="font-mono text-slate-200">
                        {selected.state_snapshot?.policy_result?.verdict || "n/a"}
                      </span>
                    </p>
                  )}
                </div>

                {/* Structured Operational Report */}
                {selected.final_report && (
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.07] p-4 text-xs">
                    <h3 className="mb-2 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-emerald-300">
                      <Sparkles className="h-3.5 w-3.5" />
                      Reporting Agent — Structured Operational Report
                    </h3>
                    <p className="font-medium leading-relaxed text-slate-100">
                      {selected.final_report.executive_summary}
                    </p>
                    {selected.final_report.root_cause_findings && (
                      <p className="mt-2 leading-relaxed text-slate-300">
                        <strong className="text-slate-100">Findings: </strong>
                        {selected.final_report.root_cause_findings}
                      </p>
                    )}
                    {Array.isArray(selected.final_report.recommendations) && (
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-300">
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
