import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  GitBranch,
  History,
  Layers,
  ShieldAlert,
  Timer,
  XCircle,
} from "lucide-react";
import { OrchestrationCanvas } from "../components/OrchestrationCanvas";
import {
  Card,
  DataOriginBadge,
  EmptyState,
  ErrorBanner,
  KpiCard,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { api, ApiError } from "../services/apiClient";
import type { AgentStatus, ApprovalRequest, WorkflowRun } from "../types/api";
import {
  ORCHESTRATION_NODES,
  formatDurationMs,
  getWorkflowDurationMs,
  resolveOrchestrationNodes,
} from "../utils/orchestration";

function formatBriefJson(value: Record<string, any> | null): string {
  if (!value || Object.keys(value).length === 0) return "No recorded payload for this stage.";
  return JSON.stringify(value, null, 2);
}

function summarizeData(value: Record<string, any> | null, emptyText: string): string {
  if (!value) return emptyText;
  if (typeof value.summary === "string" && value.summary.trim()) return value.summary;
  if (typeof value.executive_summary === "string" && value.executive_summary.trim()) {
    return value.executive_summary;
  }
  if (typeof value.reason === "string" && value.reason.trim()) return value.reason;
  const keys = Object.keys(value);
  if (keys.length === 0) return emptyText;
  return keys
    .slice(0, 4)
    .map((k) => {
      const v = value[k];
      const rendered =
        v === null || v === undefined
          ? "null"
          : Array.isArray(v)
            ? `[${v.length} item(s)]`
            : typeof v === "object"
              ? "{...}"
              : String(v);
      return `${k}: ${rendered}`;
    })
    .join(" · ");
}

export function AgentsPage() {
  const [agentStatuses, setAgentStatuses] = useState<AgentStatus[]>([]);
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [workflowTotal, setWorkflowTotal] = useState(0);
  const [approvalsByWf, setApprovalsByWf] = useState<Record<string, ApprovalRequest>>({});
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>("");
  const [selectedNodeKey, setSelectedNodeKey] = useState<string>("intake");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const [agentRes, wfRes, appRes] = await Promise.all([
          api.listAgents(controller.signal),
          Promise.resolve(api.listWorkflows(undefined, controller.signal))
            .then((res) => res ?? { items: [] as WorkflowRun[], total: 0, skip: 0, limit: 50 })
            .catch(() => ({ items: [] as WorkflowRun[], total: 0, skip: 0, limit: 50 })),
          Promise.resolve(api.listApprovals())
            .then((res) => (Array.isArray(res) ? res : ([] as ApprovalRequest[])))
            .catch(() => [] as ApprovalRequest[]),
        ]);
        if (controller.signal.aborted) return;

        setAgentStatuses(Array.isArray(agentRes) ? agentRes : []);
        const wfList = wfRes.items || [];
        setRuns(wfList);
        setWorkflowTotal(wfRes.total || wfList.length);

        const appMap: Record<string, ApprovalRequest> = {};
        for (const a of appRes) {
          if (!appMap[a.workflow_run_id]) {
            appMap[a.workflow_run_id] = a;
          }
        }
        setApprovalsByWf(appMap);

        if (wfList.length > 0) {
          const first = wfList[0];
          setSelectedWorkflowId(first.id);
          setSelectedNodeKey(first.current_node || "intake");
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
          return;
        }
        setError(err instanceof ApiError ? err.message : "Failed to load agents.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, []);

  const selectedWorkflow = useMemo(
    () => runs.find((r) => r.id === selectedWorkflowId) || runs[0] || null,
    [runs, selectedWorkflowId]
  );

  const selectedApproval = selectedWorkflow
    ? approvalsByWf[selectedWorkflow.id] || null
    : null;

  const nodesByKey = useMemo(
    () => resolveOrchestrationNodes(selectedWorkflow, selectedApproval),
    [selectedWorkflow, selectedApproval]
  );

  // Merge backend /agents/status counts with trace counts for all 8 nodes
  const nodeRunCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const spec of ORCHESTRATION_NODES) counts[spec.key] = 0;

    for (const wf of runs) {
      const trace = wf.state_snapshot?.node_trace;
      if (Array.isArray(trace)) {
        for (const step of trace) {
          if (step?.node && step.node in counts) {
            counts[step.node] += 1;
          }
        }
      }
    }
    for (const item of agentStatuses) {
      if (item.node_name in counts) {
        counts[item.node_name] = Math.max(counts[item.node_name], item.total_executions);
      }
    }
    return counts;
  }, [agentStatuses, runs]);

  const metrics = useMemo(() => {
    const active = runs.filter(
      (r) => r.status === "running" || r.status === "awaiting_approval"
    ).length;
    const completed = runs.filter((r) => r.status === "completed").length;
    const failed = runs.filter((r) => r.status === "failed").length;

    const durations = runs
      .map((r) => getWorkflowDurationMs(r))
      .filter((d): d is number => d !== null);
    const avgMs =
      durations.length > 0
        ? durations.reduce((acc, d) => acc + d, 0) / durations.length
        : null;

    return { active, completed, failed, avgMs };
  }, [runs]);

  const selectedAgentInfo =
    nodesByKey[selectedNodeKey] || nodesByKey[ORCHESTRATION_NODES[0].key];

  // Historical executions of the selected agent across recent runs
  const selectedAgentHistory = useMemo(() => {
    const entries: Array<{
      workflowId: string;
      threadId: string;
      workflowStatus: string;
      status: string;
      summary: string;
      timestamp: string;
    }> = [];
    for (const wf of runs) {
      const trace = Array.isArray(wf.state_snapshot?.node_trace)
        ? wf.state_snapshot.node_trace
        : [];
      const hit = trace.find((s: any) => s?.node === selectedNodeKey);
      if (hit) {
        entries.push({
          workflowId: wf.id,
          threadId: wf.thread_id,
          workflowStatus: wf.status,
          status: hit.status || "completed",
          summary: hit.summary || "Stage executed",
          timestamp: hit.timestamp || wf.started_at,
        });
      }
    }
    return entries.slice(0, 8);
  }, [runs, selectedNodeKey]);

  const timelineItems = useMemo(() => {
    return ORCHESTRATION_NODES.map((spec) => nodesByKey[spec.key]).filter(Boolean);
  }, [nodesByKey]);

  const requiresApprovalFlag =
    selectedWorkflow?.state_snapshot?.policy_result?.verdict === "require_approval" ||
    selectedWorkflow?.status === "awaiting_approval" ||
    Boolean(selectedApproval);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="LangGraph Architecture · Multi-Agent Orchestration"
        title="Specialized AI Agents"
        subtitle="Interactive orchestration canvas, node-level state inspection, and live sequential execution timeline backed by LangGraph checkpoints."
        actions={
          runs.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
                Inspect Run:
              </span>
              <select
                aria-label="Inspect Workflow Run"
                value={selectedWorkflow?.id || ""}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedWorkflowId(id);
                  const nextWf = runs.find((r) => r.id === id);
                  if (nextWf?.current_node) {
                    setSelectedNodeKey(nextWf.current_node);
                  }
                }}
                className="max-w-[260px] rounded-lg border border-[#18181B]/16 bg-[#FCFBF7] px-3 py-2 font-mono text-xs text-[#18181B] outline-none focus:border-[#9A6B2F]"
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.thread_id} ({r.status.replace(/_/g, " ")})
                  </option>
                ))}
              </select>
            </div>
          )
        }
      />

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState label="Loading LangGraph orchestration topology and telemetry..." />
      ) : (
        <div className="space-y-6">
          {/* D. Agent & Orchestration Metrics Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <KpiCard
              label="Total Agents"
              value={ORCHESTRATION_NODES.length}
              sublabel="8 LangGraph graph nodes"
              accent="blue"
              icon={<Bot className="h-4 w-4" />}
            />
            <KpiCard
              label="Active Executions"
              value={metrics.active}
              sublabel="Running or awaiting HITL"
              accent="amber"
              icon={<Activity className="h-4 w-4" />}
            />
            <KpiCard
              label="Completed Executions"
              value={metrics.completed}
              sublabel={`${nodeRunCounts.intake + nodeRunCounts.investigation + nodeRunCounts.policy} node steps audited`}
              accent="emerald"
              icon={<CheckCircle2 className="h-4 w-4" />}
            />
            <KpiCard
              label="Failed Executions"
              value={metrics.failed}
              sublabel={metrics.failed === 0 ? "Zero workflow crashes" : "Inspect failure stage"}
              accent="rose"
              icon={<XCircle className="h-4 w-4" />}
            />
            <KpiCard
              label="Avg Execution Duration"
              value={metrics.avgMs !== null ? formatDurationMs(metrics.avgMs) : "Unavailable"}
              sublabel={
                metrics.avgMs !== null
                  ? "Measured start → completion"
                  : "No finished runs recorded"
              }
              accent="violet"
              icon={<Timer className="h-4 w-4" />}
            />
            <KpiCard
              label="Total Workflow Runs"
              value={workflowTotal}
              sublabel="Persistent Postgres/SQLite"
              accent="blue"
              icon={<Layers className="h-4 w-4" />}
            />
          </div>

          {/* A. Large Central Interactive Multi-Agent Orchestration Canvas */}
          <OrchestrationCanvas
            workflow={selectedWorkflow}
            nodesByKey={nodesByKey}
            selectedNodeKey={selectedNodeKey}
            onSelectNode={setSelectedNodeKey}
            nodeRunCounts={nodeRunCounts}
            title="Multi-Agent Orchestration Canvas"
            subtitle={
              selectedWorkflow
                ? `Showing stateful execution path for ${selectedWorkflow.thread_id} (${selectedWorkflow.status.replace(/_/g, " ")}). Click any agent node below to inspect inputs, outputs, and execution history.`
                : "No workflow executions yet. Showing all 8 configured LangGraph orchestration nodes — click any node to inspect its role and responsibilities."
            }
          />

          {/* B & C. Selected Agent Details Panel + Live Execution Timeline */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Selected Agent Details Panel */}
            <Card
              className="p-5 lg:col-span-5"
              data-testid="agent-details-panel"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#18181B]/10 pb-4">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#9A6B2F]">
                    Stage {selectedAgentInfo.spec.stage} · {selectedAgentInfo.spec.nodeType}
                  </div>
                  <h2 className="mt-1 font-serif text-lg font-semibold text-[#18181B]">
                    {selectedAgentInfo.spec.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    {selectedAgentInfo.spec.role}
                  </p>
                </div>
                <StatusBadge value={selectedAgentInfo.state} />
              </div>

              <div className="mt-4 space-y-4 text-xs">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
                    Purpose
                  </p>
                  <p className="mt-1 leading-relaxed text-[#18181B]">
                    {selectedAgentInfo.spec.purpose}
                  </p>
                </div>

                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
                    Contract &amp; Token Budget
                  </p>
                  <p className="mt-1 rounded border border-[#18181B]/10 bg-[#F6F3EC] px-2.5 py-1.5 font-mono text-[11px] text-[#18181B]">
                    {selectedAgentInfo.spec.contract} · {selectedAgentInfo.spec.tokenBudget}
                  </p>
                </div>

                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
                    Responsibilities
                  </p>
                  <ul className="mt-1.5 space-y-1 text-[#18181B]">
                    {selectedAgentInfo.spec.responsibilities.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#9A6B2F]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3">
                  <div>
                    <span className="block font-mono text-[10px] uppercase text-[#52525B]">
                      Related Workflow ID
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] font-medium text-[#7D5522]">
                      {selectedWorkflow ? selectedWorkflow.thread_id : "None"}
                    </span>
                  </div>
                  <div>
                    <span className="block font-mono text-[10px] uppercase text-[#52525B]">
                      Stage Duration
                    </span>
                    <span className="mt-0.5 block font-mono text-[11px] text-[#18181B] tabular-nums">
                      {formatDurationMs(selectedAgentInfo.durationMs)}
                    </span>
                  </div>
                  <div className="col-span-2 border-t border-[#18181B]/10 pt-2">
                    <span className="block font-mono text-[10px] uppercase text-[#52525B]">
                      Latest Execution Note
                    </span>
                    <span className="mt-0.5 block text-[#18181B]">
                      {selectedAgentInfo.traceStep?.summary || selectedAgentInfo.reason}
                    </span>
                  </div>
                </div>

                {selectedAgentInfo.errorInfo && (
                  <div className="flex items-start gap-2 rounded-lg border border-[#9F2B2B]/35 bg-[#9F2B2B]/[0.06] p-3 text-[#7F1D1D]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#9F2B2B]" />
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-[#9F2B2B]">
                        Error / Blocking Condition
                      </span>
                      <p className="mt-0.5">{selectedAgentInfo.errorInfo}</p>
                    </div>
                  </div>
                )}

                <div className="space-y-2.5">
                  <div>
                    <span className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
                      Input Received
                    </span>
                    <pre className="max-h-36 overflow-auto rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-2.5 font-mono text-[11px] text-[#18181B]">
                      {formatBriefJson(selectedAgentInfo.inputData)}
                    </pre>
                  </div>
                  <div>
                    <span className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
                      Output Produced
                    </span>
                    <pre className="max-h-40 overflow-auto rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-2.5 font-mono text-[11px] text-[#2E6F5E]">
                      {formatBriefJson(selectedAgentInfo.outputData)}
                    </pre>
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
                      <History className="h-3 w-3 text-[#9A6B2F]" />
                      Node Execution History ({selectedAgentHistory.length})
                    </span>
                    <span className="font-mono text-[10px] text-[#52525B]">
                      Total recorded: {nodeRunCounts[selectedAgentInfo.spec.key] ?? 0}
                    </span>
                  </div>
                  {selectedAgentHistory.length === 0 ? (
                    <p className="rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3 text-[#52525B]">
                      No traced executions recorded for this node yet.
                    </p>
                  ) : (
                    <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                      {selectedAgentHistory.map((h, i) => (
                        <button
                          key={`${h.workflowId}-${i}`}
                          type="button"
                          onClick={() => setSelectedWorkflowId(h.workflowId)}
                          className="block w-full rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] px-3 py-2 text-left transition hover:border-[#9A6B2F]/55"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-medium text-[#7D5522]">
                              {h.threadId}
                            </span>
                            <StatusBadge value={h.status} />
                          </div>
                          <p className="mt-1 line-clamp-1 text-[11px] text-[#52525B]">
                            {h.summary}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Card>

            {/* C. Live Execution Timeline */}
            <Card
              className="p-5 lg:col-span-7"
              data-testid="agent-execution-timeline"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#18181B]/10 pb-3.5">
                <div>
                  <h2 className="flex items-center gap-2 font-serif text-base font-semibold text-[#18181B]">
                    <Cpu className="h-4 w-4 text-[#9A6B2F]" />
                    Sequential Agent Execution Timeline
                  </h2>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    Chronological step trace, inputs received, outputs returned, and HITL governance checkpoints.
                  </p>
                </div>
                {selectedWorkflow && (
                  <div className="flex items-center gap-2">
                    <DataOriginBadge isDemo={selectedWorkflow.is_demo} />
                    <StatusBadge value={selectedWorkflow.status} />
                    {requiresApprovalFlag && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#9A6B2F]/40 bg-[#F6F1E5] px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase text-[#7D5522]">
                        <ShieldAlert className="h-3 w-3" />
                        Approval Required
                      </span>
                    )}
                  </div>
                )}
              </div>

              {!selectedWorkflow ? (
                <EmptyState
                  icon={<GitBranch className="h-5 w-5" />}
                  title="No workflow executions recorded"
                  description="Submit an operational request and trigger Run AI to inspect the live LangGraph agent timeline."
                />
              ) : (
                <div className="space-y-3">
                  {timelineItems.map((item) => {
                    const isSelected = selectedNodeKey === item.spec.key;
                    const inputSummary = summarizeData(item.inputData, "Inherited workflow state");
                    const outputSummary = summarizeData(item.outputData, item.reason);
                    const needsHitl =
                      item.spec.key === "approval_gate" && requiresApprovalFlag;

                    return (
                      <button
                        key={item.spec.key}
                        type="button"
                        onClick={() => setSelectedNodeKey(item.spec.key)}
                        className={`block w-full rounded-xl border p-3.5 text-left transition ${
                          isSelected
                            ? "border-[#9A6B2F] bg-[#F6F1E5]"
                            : "border-[#18181B]/12 bg-[#F6F3EC]/70 hover:border-[#9A6B2F]/45"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="flex h-6 w-6 items-center justify-center rounded border border-[#9A6B2F]/35 bg-[#FCFBF7] font-mono text-[10px] font-semibold text-[#7D5522] tabular-nums">
                              {item.spec.stage}
                            </span>
                            <span className="font-serif text-sm font-semibold text-[#18181B]">
                              {item.spec.name}
                            </span>
                            {needsHitl && (
                              <span className="rounded border border-[#9A6B2F]/40 bg-[#F6F1E5] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[#7D5522]">
                                Human Approval Gate
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {item.durationMs !== null && (
                              <span className="flex items-center gap-1 font-mono text-[10px] text-[#52525B] tabular-nums">
                                <Clock className="h-3 w-3" />
                                {formatDurationMs(item.durationMs)}
                              </span>
                            )}
                            <StatusBadge value={item.state} />
                          </div>
                        </div>

                        <div className="mt-2.5 grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-3">
                          <div className="rounded border border-[#18181B]/10 bg-[#FCFBF7] p-2">
                            <span className="block font-mono text-[9px] uppercase text-[#52525B]">
                              Received
                            </span>
                            <span className="mt-0.5 line-clamp-2 text-[#18181B]">
                              {inputSummary}
                            </span>
                          </div>
                          <div className="rounded border border-[#18181B]/10 bg-[#FCFBF7] p-2">
                            <span className="block font-mono text-[9px] uppercase text-[#52525B]">
                              Action Performed
                            </span>
                            <span className="mt-0.5 line-clamp-2 text-[#18181B]">
                              {item.traceStep?.summary || item.reason}
                            </span>
                          </div>
                          <div className="rounded border border-[#18181B]/10 bg-[#FCFBF7] p-2">
                            <span className="block font-mono text-[9px] uppercase text-[#52525B]">
                              Returned
                            </span>
                            <span className="mt-0.5 line-clamp-2 text-[#2E6F5E]">
                              {item.errorInfo ? item.errorInfo : outputSummary}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
