import { useEffect, useState } from "react";
import { Ban, GitBranch } from "lucide-react";
import {
  Card,
  DataOriginBadge,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { api, ApiError } from "../services/apiClient";
import type { WorkflowRun } from "../types/api";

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

  useEffect(() => {
    void loadWorkflows(statusFilter);
  }, [statusFilter]);

  return (
    <div>
      <PageHeader
        title="LangGraph Workflows"
        subtitle="Inspect stateful agent execution traces, persistent checkpoints, and final operational reports."
        actions={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-800 bg-[#0F141E] px-3 py-1.5 text-xs text-slate-200"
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
          <Card className="divide-y divide-slate-800/60 overflow-hidden">
            {runs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No workflow runs found.
              </div>
            ) : (
              runs.map((wf) => (
                <button
                  key={wf.id}
                  onClick={() => setSelected(wf)}
                  className={`block w-full p-4 text-left transition-colors hover:bg-slate-800/30 ${
                    selected?.id === wf.id ? "bg-cyan-500/10" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-mono text-xs text-cyan-300">
                      <GitBranch className="h-3.5 w-3.5" />
                      {wf.thread_id}
                    </span>
                    <DataOriginBadge isDemo={wf.is_demo} />
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <StatusBadge value={wf.status} />
                    <span className="font-mono text-[11px] text-slate-500">
                      {wf.step_count} steps · node: {wf.current_node}
                    </span>
                  </div>
                </button>
              ))
            )}
          </Card>

          <Card className="p-6 lg:col-span-2">
            {!selected ? (
              <div className="py-16 text-center text-xs text-slate-500">
                Select a workflow run to inspect node transitions and report output.
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div>
                    <p className="font-mono text-xs text-cyan-300">
                      {selected.thread_id}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Started {new Date(selected.started_at).toLocaleString()}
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
                          className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          {cancellingId === selected.id
                            ? "Cancelling..."
                            : "Cancel Workflow"}
                        </button>
                      )}
                  </div>
                </div>

                {/* Node Execution Trace */}
                <div>
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Node Execution Trace
                  </h3>
                  {Array.isArray(selected.state_snapshot?.node_trace) &&
                  selected.state_snapshot.node_trace.length > 0 ? (
                    <div className="space-y-2">
                      {selected.state_snapshot.node_trace.map(
                        (step: any, idx: number) => (
                          <div
                            key={idx}
                            className="flex items-start gap-3 rounded-lg border border-slate-800 bg-[#080B11] p-3 text-xs"
                          >
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 font-mono text-[10px] text-cyan-300">
                              {step.step}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-slate-200">
                                  {step.agent}{" "}
                                  <span className="font-mono text-[11px] font-normal text-slate-500">
                                    ({step.node})
                                  </span>
                                </span>
                                <StatusBadge value={step.status} />
                              </div>
                              <p className="mt-1 text-slate-400">{step.summary}</p>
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
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-xs">
                    <h3 className="mb-2 font-semibold uppercase tracking-wider text-emerald-300">
                      Reporting Agent — Structured Operational Report
                    </h3>
                    <p className="font-medium text-slate-100">
                      {selected.final_report.executive_summary}
                    </p>
                    {selected.final_report.root_cause_findings && (
                      <p className="mt-2 text-slate-300">
                        <strong className="text-slate-200">Findings: </strong>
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
