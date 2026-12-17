import { useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Clock, GitBranch } from "lucide-react";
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
  EmptyState,
  ErrorBanner,
  KpiCard,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { api, ApiError } from "../services/apiClient";
import type { ObservabilityMetrics } from "../types/api";

export function ObservabilityPage() {
  const [metrics, setMetrics] = useState<ObservabilityMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await api.getObservabilityMetrics(controller.signal);
        if (!controller.signal.aborted) {
          setMetrics(res);
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
          return;
        }
        setError(
          err instanceof ApiError ? err.message : "Failed to load observability."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, []);

  if (loading) {
    return <LoadingState label="Aggregating observability telemetry..." />;
  }

  return (
    <div>
      <PageHeader
        eyebrow="Platform Telemetry"
        title="Observability & Reliability"
        subtitle="Execution durations, retry counters, audit event frequencies, and tool failure tracking."
      />
      <ErrorBanner message={error} />

      {metrics && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Tool Success Rate"
              value={`${metrics.execution_metrics.success_rate_pct}%`}
              sublabel={`${metrics.execution_metrics.successful_executions} succeeded / ${metrics.execution_metrics.total_tool_executions} total`}
              icon={<CheckCircle2 className="h-4 w-4" />}
              accent="emerald"
            />
            <KpiCard
              label="Avg Tool Latency"
              value={`${metrics.execution_metrics.avg_duration_ms} ms`}
              sublabel="Measured tool adapter runtime"
              icon={<Clock className="h-4 w-4" />}
              accent="blue"
            />
            <KpiCard
              label="Total Retry Attempts"
              value={metrics.execution_metrics.total_retries}
              sublabel="Transient adapter recoveries"
              icon={<Activity className="h-4 w-4" />}
              accent="amber"
            />
            <KpiCard
              label="Avg Workflow Steps"
              value={metrics.avg_workflow_steps}
              sublabel="LangGraph nodes per execution"
              icon={<GitBranch className="h-4 w-4" />}
              accent="violet"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-4 text-sm font-semibold text-slate-100">
                Tool Call Breakdown
              </h2>
              {metrics.tool_breakdown.length === 0 ? (
                <EmptyState
                  icon={<Activity className="h-5 w-5" />}
                  title="No tool telemetry yet"
                  description="Execute workflows or run tools to inspect per-tool success and failure rates."
                />
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={metrics.tool_breakdown}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                      <XAxis dataKey="tool_name" stroke="#64748B" fontSize={10} />
                      <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0C1220",
                          borderColor: "rgba(255,255,255,0.12)",
                          borderRadius: "12px",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="success_count" stackId="a" fill="#10B981" name="Success" />
                      <Bar dataKey="failure_count" stackId="a" fill="#F43F5E" name="Failed" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="mb-4 text-sm font-semibold text-slate-100">
                Tool Latency & Retry Matrix
              </h2>
              {metrics.tool_breakdown.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">
                  No tool execution latency rows recorded yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="py-2.5">Tool</th>
                        <th className="py-2.5">Calls</th>
                        <th className="py-2.5">Avg ms</th>
                        <th className="py-2.5">Max ms</th>
                        <th className="py-2.5">Retries</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {metrics.tool_breakdown.map((row) => (
                        <tr key={row.tool_name}>
                          <td className="py-2.5 font-mono text-blue-300">
                            {row.tool_name}
                          </td>
                          <td className="py-2.5 font-mono tabular-nums">{row.total_calls}</td>
                          <td className="py-2.5 font-mono tabular-nums">{row.avg_duration_ms}</td>
                          <td className="py-2.5 font-mono tabular-nums">{row.max_duration_ms}</td>
                          <td className="py-2.5 font-mono tabular-nums">{row.total_retries}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          {/* Operational Events & Error Tracking */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-100">
                Top Audit Event Categories
              </h2>
              {metrics.event_breakdown.length === 0 ? (
                <p className="text-xs text-slate-500">No audit event volume yet.</p>
              ) : (
                <div className="space-y-2">
                  {metrics.event_breakdown.slice(0, 8).map((ev) => (
                    <div
                      key={ev.event_type}
                      className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#060911]/85 px-3.5 py-2 text-xs"
                    >
                      <span className="font-mono text-slate-200">{ev.event_type}</span>
                      <span className="font-mono text-violet-300">{ev.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-100">
                <AlertTriangle className="h-4 w-4 text-rose-400" />
                Error Tracking ({metrics.recent_failures.length})
              </h2>
              {metrics.recent_failures.length === 0 ? (
                <p className="text-xs text-slate-500">Zero failed tool executions recorded.</p>
              ) : (
                <div className="space-y-2">
                  {metrics.recent_failures.map((fail) => (
                    <div
                      key={fail.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/25 bg-rose-500/[0.07] px-4 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-rose-300">{fail.tool_name}</span>
                        <p className="mt-0.5 truncate text-slate-300">{fail.error_message}</p>
                      </div>
                      <StatusBadge value={fail.status} />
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
