import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  GitBranch,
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
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { api, ApiError } from "../services/apiClient";
import type { DashboardSummary } from "../types/api";

export function CommandCenterPage() {
  const navigate = useNavigate();
  const [scope, setScope] = useState<"all" | "live" | "demo">("all");
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async (activeScope: "all" | "live" | "demo") => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDashboardSummary(activeScope);
      setSummary(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData(scope);
  }, [scope]);

  if (loading && !summary) {
    return <LoadingState label="Loading Command Center telemetry..." />;
  }

  return (
    <div>
      <PageHeader
        title="AI Command Center"
        subtitle="Real-time orchestration telemetry, human authorization gates, and enterprise system health."
        actions={
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-slate-800 bg-[#0F141E] p-0.5 text-xs">
              {(["all", "live", "demo"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setScope(s)}
                  className={`rounded-md px-3 py-1 font-medium capitalize transition-colors ${
                    scope === s
                      ? "bg-cyan-500/20 text-cyan-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <button
              onClick={() => void loadData(scope)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0F141E] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        }
      />

      <ErrorBanner message={error} />

      {summary && (
        <>
          {/* Live vs Demo Distinction Banner */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#0B0F17] px-4 py-2.5 text-xs text-slate-400">
            <div className="flex items-center gap-3">
              <span>
                Live Workflows:{" "}
                <strong className="font-mono text-cyan-300">
                  {summary.kpis.live_workflow_count}
                </strong>
              </span>
              <span className="text-slate-700">|</span>
              <span>
                Demo Workflows:{" "}
                <strong className="font-mono text-violet-300">
                  {summary.kpis.demo_workflow_count}
                </strong>
              </span>
              <span className="text-slate-700">|</span>
              <span>
                AI Mode:{" "}
                <strong className="font-mono text-slate-200">
                  {summary.system_health.ai_mode}
                </strong>
              </span>
            </div>
            <span>
              Tool Success Rate:{" "}
              <strong className="font-mono text-emerald-300">
                {summary.execution_metrics.success_rate_pct}%
              </strong>{" "}
              ({summary.execution_metrics.avg_duration_ms} ms avg)
            </span>
          </div>

          {/* Interactive KPI Row */}
          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <button
              onClick={() => navigate("/workflows")}
              className="rounded-xl border border-slate-800 bg-[#0F141E] p-4 text-left transition hover:border-cyan-500/40"
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Total Workflows</span>
                <GitBranch className="h-4 w-4 text-cyan-400" />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-slate-100">
                {summary.kpis.total_workflows}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {summary.kpis.total_requests} operational requests
              </div>
            </button>

            <button
              onClick={() => navigate("/workflows")}
              className="rounded-xl border border-slate-800 bg-[#0F141E] p-4 text-left transition hover:border-cyan-500/40"
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Active Workflows</span>
                <Activity className="h-4 w-4 text-sky-400" />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-sky-300">
                {summary.kpis.active_workflows}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Running or awaiting gate
              </div>
            </button>

            <button
              onClick={() => navigate("/workflows")}
              className="rounded-xl border border-slate-800 bg-[#0F141E] p-4 text-left transition hover:border-emerald-500/40"
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Completed</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-emerald-300">
                {summary.kpis.completed_workflows}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Verified & reported
              </div>
            </button>

            <button
              onClick={() => navigate("/approvals")}
              className="rounded-xl border border-slate-800 bg-[#0F141E] p-4 text-left transition hover:border-amber-500/40"
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Pending Approvals</span>
                <Clock className="h-4 w-4 text-amber-400" />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-amber-300">
                {summary.kpis.pending_approvals}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Human-in-the-loop gates
              </div>
            </button>

            <button
              onClick={() => navigate("/observability")}
              className="rounded-xl border border-slate-800 bg-[#0F141E] p-4 text-left transition hover:border-rose-500/40"
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Failed / Rejected</span>
                <XCircle className="h-4 w-4 text-rose-400" />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-rose-300">
                {summary.kpis.failed_workflows + summary.kpis.rejected_workflows}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {summary.kpis.failed_workflows} failed · {summary.kpis.rejected_workflows} rejected
              </div>
            </button>
          </div>

          {/* Charts Row */}
          <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-4 text-sm font-semibold text-slate-200">
                Workflow Execution Timeline
              </h2>
              {summary.workflow_timeline.length === 0 ? (
                <div className="flex h-56 items-center justify-center text-xs text-slate-500">
                  No workflows recorded in this scope yet. Submit a request or seed demo data in Settings.
                </div>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={summary.workflow_timeline}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                      <XAxis dataKey="label" stroke="#64748B" fontSize={11} />
                      <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0F141E",
                          borderColor: "#1E293B",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="completed" stackId="a" fill="#10B981" name="Completed" />
                      <Bar dataKey="awaiting_approval" stackId="a" fill="#F59E0B" name="Awaiting Approval" />
                      <Bar dataKey="rejected" stackId="a" fill="#F43F5E" name="Rejected" />
                      <Bar dataKey="failed" stackId="a" fill="#9F1239" name="Failed" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="mb-4 text-sm font-semibold text-slate-200">
                Agent Activity Distribution
              </h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={summary.agent_activity}
                    layout="vertical"
                    margin={{ left: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis type="number" stroke="#64748B" fontSize={11} allowDecimals={false} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      stroke="#94A3B8"
                      fontSize={11}
                      width={120}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0F141E",
                        borderColor: "#1E293B",
                        fontSize: "12px",
                      }}
                    />
                    <Bar
                      dataKey="total_executions"
                      fill="#06B6D4"
                      radius={[0, 4, 4, 0]}
                      name="Node Executions"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Pending Approvals + Incidents + System Health + Recent Events */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                  <ShieldAlert className="h-4 w-4 text-amber-400" />
                  Pending Approvals
                </h2>
                <button
                  onClick={() => navigate("/approvals")}
                  className="text-xs text-cyan-400 hover:underline"
                >
                  Open Queue
                </button>
              </div>
              {summary.pending_approval_items.length === 0 ? (
                <p className="text-xs text-slate-500">No pending approval gates.</p>
              ) : (
                <div className="space-y-3">
                  {summary.pending_approval_items.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => navigate("/approvals")}
                      className="cursor-pointer rounded-lg border border-slate-800 bg-[#080B11] p-3 hover:border-amber-500/40"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <DataOriginBadge isDemo={item.is_demo} />
                        <span className="font-mono text-[11px] text-amber-300">
                          Risk {item.risk_score}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-200">
                        {item.proposed_action}
                      </p>
                      <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">
                        {item.reason}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                  <AlertTriangle className="h-4 w-4 text-rose-400" />
                  Recent Incidents & Service Health
                </h2>
              </div>
              <div className="mb-4 space-y-2">
                {summary.system_health.services.map((svc) => (
                  <div
                    key={svc.name}
                    className="flex items-center justify-between rounded border border-slate-800/80 bg-[#080B11] px-3 py-1.5 text-xs"
                  >
                    <span className="font-mono text-slate-200">{svc.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-500">
                        {svc.p95_latency_ms}ms
                      </span>
                      <StatusBadge value={svc.status} />
                    </div>
                  </div>
                ))}
              </div>
              {summary.recent_incidents.length > 0 && (
                <div className="space-y-2 border-t border-slate-800 pt-3">
                  {summary.recent_incidents.map((inc) => (
                    <div key={inc.id} className="flex items-center justify-between text-xs">
                      <div className="min-w-0 pr-2">
                        <span className="font-mono text-cyan-300">
                          {inc.ticket_number}
                        </span>{" "}
                        <span className="truncate text-slate-300">{inc.title}</span>
                      </div>
                      <StatusBadge value={inc.status} />
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-200">
                  Recent Audit Activity
                </h2>
                <button
                  onClick={() => navigate("/audit-logs")}
                  className="text-xs text-cyan-400 hover:underline"
                >
                  View All
                </button>
              </div>
              <div className="space-y-2.5">
                {summary.recent_activity.slice(0, 7).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-start justify-between gap-2 border-b border-slate-800/60 pb-2 text-xs last:border-none"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11px] text-slate-200">
                        {ev.event_type}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {ev.actor_email || ev.actor_type} · {ev.resource_type}
                      </p>
                    </div>
                    <StatusBadge value={ev.status} />
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
