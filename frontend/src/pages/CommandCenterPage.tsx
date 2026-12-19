import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cpu,
  GitBranch,
  Inbox,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Card,
  DataOriginBadge,
  EmptyState,
  ErrorBanner,
  KpiCard,
  LoadingState,
  PageHeader,
  SimulatedBadge,
  StatusBadge,
} from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { api, ApiError } from "../services/apiClient";
import type { DashboardSummary, OperationalRequest } from "../types/api";

export function CommandCenterPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [scope, setScope] = useState<"all" | "live" | "demo">("all");
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [recentRequests, setRecentRequests] = useState<OperationalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async (activeScope: "all" | "live" | "demo", signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, reqRes] = await Promise.all([
        api.getDashboardSummary(activeScope, signal),
        Promise.resolve(
          api.listRequests({
            limit: "6",
            ...(activeScope === "live"
              ? { is_demo: "false" }
              : activeScope === "demo"
                ? { is_demo: "true" }
                : {}),
          })
        )
          .then((res) => res ?? { items: [] as OperationalRequest[], total: 0, skip: 0, limit: 6 })
          .catch(() => ({ items: [] as OperationalRequest[], total: 0, skip: 0, limit: 6 })),
      ]);
      if (signal?.aborted) return;
      setSummary(sumRes);
      setRecentRequests(reqRes.items || []);
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      setError(err instanceof ApiError ? err.message : "Failed to load dashboard.");
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadData(scope, controller.signal);
    return () => controller.abort();
  }, [scope]);

  if (loading && !summary) {
    return <LoadingState label="Loading Command Center telemetry..." />;
  }

  return (
    <div>
      <PageHeader
        eyebrow={`Control Room · ${user?.full_name || "Operator"} (${user?.role || "operator"})`}
        title="AI Command Center"
        subtitle="Real-time LangGraph orchestration telemetry, human-in-the-loop governance, and operational service health."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-[#18181B]/14 bg-[#EFEAE0] p-0.5 text-xs">
              {(["all", "live", "demo"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setScope(s)}
                  className={`rounded-md px-3 py-1.5 font-medium capitalize transition-all ${
                    scope === s
                      ? "bg-[#FCFBF7] text-[#18181B] shadow-sm"
                      : "text-[#52525B] hover:text-[#18181B]"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <button
              onClick={() => void loadData(scope)}
              className="flex items-center gap-1.5 rounded-lg border border-[#18181B]/14 bg-[#FCFBF7] px-3 py-2 text-xs font-medium text-[#18181B] transition hover:border-[#9A6B2F]/55 hover:bg-[#EFEAE0]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-[#9A6B2F]" : ""}`} />
              Refresh
            </button>
          </div>
        }
      />

      <ErrorBanner message={error} />

      {summary && (
        <div className="space-y-6">
          {/* Live Telemetry & Runtime Strip */}
          <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-[#52525B]">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#2E6F5E]" />
                Live Workflows:{" "}
                <strong className="font-mono text-[#18181B]">
                  {summary.kpis.live_workflow_count}
                </strong>
              </span>
              <span className="hidden text-[#18181B]/20 sm:inline">|</span>
              <span>
                Demo Workflows:{" "}
                <strong className="font-mono text-[#7D5522]">
                  {summary.kpis.demo_workflow_count}
                </strong>
              </span>
              <span className="hidden text-[#18181B]/20 sm:inline">|</span>
              <span className="flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-[#9A6B2F]" />
                AI Mode: <StatusBadge value={summary.system_health.ai_mode} />
              </span>
              <span className="hidden text-[#18181B]/20 sm:inline">|</span>
              <SimulatedBadge
                label={`Ops Adapter: ${summary.system_health.operations_adapter}`}
              />
            </div>
            <span className="font-mono text-[#18181B] tabular-nums">
              Tool Success:{" "}
              <strong className="text-[#2E6F5E]">
                {summary.execution_metrics.success_rate_pct}%
              </strong>{" "}
              <span className="text-[#52525B]">
                ({summary.execution_metrics.avg_duration_ms} ms avg)
              </span>
            </span>
          </Card>

          {/* KPI Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <KpiCard
              label="Total Workflows"
              value={summary.kpis.total_workflows}
              sublabel={`${summary.kpis.total_requests} operational requests`}
              icon={<GitBranch className="h-4 w-4" />}
              accent="blue"
              onClick={() => navigate("/workflows")}
            />
            <KpiCard
              label="Active Workflows"
              value={summary.kpis.active_workflows}
              sublabel="Running or awaiting HITL gate"
              icon={<Activity className="h-4 w-4" />}
              accent="violet"
              onClick={() => navigate("/workflows")}
            />
            <KpiCard
              label="Completed"
              value={summary.kpis.completed_workflows}
              sublabel="Verified & report synthesized"
              icon={<CheckCircle2 className="h-4 w-4" />}
              accent="emerald"
              onClick={() => navigate("/workflows")}
            />
            <KpiCard
              label="Pending Approvals"
              value={summary.kpis.pending_approvals}
              sublabel="Human authorization queue"
              icon={<Clock className="h-4 w-4" />}
              accent="amber"
              onClick={() => navigate("/approvals")}
            />
            <KpiCard
              label="Failed / Rejected"
              value={summary.kpis.failed_workflows + summary.kpis.rejected_workflows}
              sublabel={`${summary.kpis.failed_workflows} failed · ${summary.kpis.rejected_workflows} rejected`}
              icon={<XCircle className="h-4 w-4" />}
              accent="rose"
              onClick={() => navigate("/observability")}
            />
          </div>

          {/* Analytics Row */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-base font-semibold text-[#18181B]">
                    Workflow Execution Timeline
                  </h2>
                  <p className="text-[11px] text-[#52525B]">
                    Outcome breakdown across orchestration batches
                  </p>
                </div>
                <button
                  onClick={() => navigate("/workflows")}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#9A6B2F] hover:text-[#7D5522]"
                >
                  Inspect <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
              {summary.workflow_timeline.length === 0 ? (
                <EmptyState
                  icon={<GitBranch className="h-5 w-5" />}
                  title="No workflow runs in scope"
                  description="Submit an operational request and run LangGraph to see live execution trends."
                />
              ) : (
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={summary.workflow_timeline}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(24,24,27,0.08)" vertical={false} />
                      <XAxis dataKey="label" stroke="#52525B" fontSize={11} />
                      <YAxis stroke="#52525B" fontSize={11} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#FCFBF7",
                          borderColor: "rgba(24,24,27,0.16)",
                          color: "#18181B",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="completed" stackId="a" fill="#2E6F5E" radius={[0, 0, 0, 0]} name="Completed" />
                      <Bar dataKey="awaiting_approval" stackId="a" fill="#9A6B2F" name="Awaiting Approval" />
                      <Bar dataKey="rejected" stackId="a" fill="#9F2B2B" name="Rejected" />
                      <Bar dataKey="failed" stackId="a" fill="#52525B" radius={[4, 4, 0, 0]} name="Failed" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-base font-semibold text-[#18181B]">
                    Agent Activity Distribution
                  </h2>
                  <p className="text-[11px] text-[#52525B]">
                    Audited node execution volume across LangGraph pipeline
                  </p>
                </div>
                <button
                  onClick={() => navigate("/agents")}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#9A6B2F] hover:text-[#7D5522]"
                >
                  All Nodes <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={summary.agent_activity}
                    layout="vertical"
                    margin={{ left: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(24,24,27,0.08)" horizontal={false} />
                    <XAxis type="number" stroke="#52525B" fontSize={11} allowDecimals={false} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      stroke="#18181B"
                      fontSize={11}
                      width={125}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#FCFBF7",
                        borderColor: "rgba(24,24,27,0.16)",
                        color: "#18181B",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                    />
                    <Bar
                      dataKey="total_executions"
                      fill="#9A6B2F"
                      radius={[0, 4, 4, 0]}
                      name="Node Executions"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Recent Operational Requests Table */}
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#18181B]/10 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Inbox className="h-4 w-4 text-[#9A6B2F]" />
                <h2 className="font-serif text-base font-semibold text-[#18181B]">
                  Recent Operational Requests
                </h2>
              </div>
              <button
                onClick={() => navigate("/requests")}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#9A6B2F] hover:text-[#7D5522]"
              >
                Manage All <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {recentRequests.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-[#52525B]">
                No recent requests found for this scope.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#18181B]/10 bg-[#EFEAE0]/70 font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
                    <tr>
                      <th className="px-5 py-2.5">Code & Title</th>
                      <th className="px-4 py-2.5">Service</th>
                      <th className="px-4 py-2.5">Priority</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-5 py-2.5 text-right">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#18181B]/8">
                    {recentRequests.map((req) => (
                      <tr
                        key={req.id}
                        onClick={() => navigate("/requests")}
                        className="cursor-pointer transition hover:bg-[#EFEAE0]/45"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-medium text-[#7D5522]">
                              {req.request_code}
                            </span>
                            <DataOriginBadge isDemo={req.is_demo} />
                          </div>
                          <p className="mt-0.5 font-medium text-[#18181B]">{req.title}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#52525B]">
                          {req.target_service || "auto"}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={req.priority} />
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={req.status} />
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-[11px] text-[#52525B] tabular-nums">
                          {new Date(req.created_at).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Pending Approvals + Service Health + Audit Activity */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-serif text-base font-semibold text-[#18181B]">
                  <ShieldAlert className="h-4 w-4 text-[#9A6B2F]" />
                  Pending Approvals
                </h2>
                <button
                  onClick={() => navigate("/approvals")}
                  className="text-xs font-medium text-[#9A6B2F] hover:underline"
                >
                  Open Queue
                </button>
              </div>
              {summary.pending_approval_items.length === 0 ? (
                <p className="text-xs text-[#52525B]">No pending human approval gates.</p>
              ) : (
                <div className="space-y-3">
                  {summary.pending_approval_items.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => navigate("/approvals")}
                      className="cursor-pointer rounded-lg border border-[#18181B]/12 bg-[#F6F3EC] p-3 transition hover:border-[#9A6B2F]/60"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <DataOriginBadge isDemo={item.is_demo} />
                        <span className="font-mono text-[11px] font-medium text-[#7D5522] tabular-nums">
                          Risk {item.risk_score}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[#18181B]">
                        {item.proposed_action}
                      </p>
                      <p className="mt-1 line-clamp-2 text-[11px] text-[#52525B]">
                        {item.reason}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-serif text-base font-semibold text-[#18181B]">
                  <AlertTriangle className="h-4 w-4 text-[#9F2B2B]" />
                  Service Health &amp; Incidents
                </h2>
                <SimulatedBadge label="Simulated" />
              </div>
              <div className="mb-4 space-y-2">
                {summary.system_health.services.map((svc) => (
                  <div
                    key={svc.name}
                    className="flex items-center justify-between rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] px-3 py-2 text-xs"
                  >
                    <span className="font-mono text-[#18181B]">{svc.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-[#52525B] tabular-nums">
                        {svc.p95_latency_ms}ms
                      </span>
                      <StatusBadge value={svc.status} />
                    </div>
                  </div>
                ))}
              </div>
              {summary.recent_incidents.length > 0 && (
                <div className="space-y-2 border-t border-[#18181B]/10 pt-3">
                  {summary.recent_incidents.map((inc) => (
                    <div key={inc.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-mono font-medium text-[#7D5522]">
                          {inc.ticket_number}
                        </span>{" "}
                        <span className="truncate text-[#18181B]">{inc.title}</span>
                      </div>
                      <StatusBadge value={inc.status} />
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-serif text-base font-semibold text-[#18181B]">
                  Recent Audit Activity
                </h2>
                <button
                  onClick={() => navigate("/audit-logs")}
                  className="text-xs font-medium text-[#9A6B2F] hover:underline"
                >
                  View All
                </button>
              </div>
              {summary.recent_activity.length === 0 ? (
                <p className="text-xs text-[#52525B]">No recent audit events recorded.</p>
              ) : (
                <div className="space-y-2.5">
                  {summary.recent_activity.slice(0, 7).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-start justify-between gap-2 border-b border-[#18181B]/8 pb-2 text-xs last:border-none"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[11px] font-medium text-[#18181B]">
                          {ev.event_type}
                        </p>
                        <p className="truncate text-[11px] text-[#52525B]">
                          {ev.actor_email || ev.actor_type} · {ev.resource_type}
                        </p>
                      </div>
                      <StatusBadge value={ev.status} />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
