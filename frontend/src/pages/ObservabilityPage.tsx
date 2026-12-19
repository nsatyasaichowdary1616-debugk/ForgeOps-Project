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
              <h2 className="mb-4 font-serif text-base font-semibold text-[#18181B]">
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
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(24,24,27,0.08)" vertical={false} />
                      <XAxis dataKey="tool_name" stroke="#52525B" fontSize={10} />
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
                      <Bar dataKey="success_count" stackId="a" fill="#2E6F5E" name="Success" />
                      <Bar dataKey="failure_count" stackId="a" fill="#9F2B2B" name="Failed" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="mb-4 font-serif text-base font-semibold text-[#18181B]">
                Tool Latency &amp; Retry Matrix
              </h2>
              {metrics.tool_breakdown.length === 0 ? (
                <p className="py-12 text-center text-xs text-[#52525B]">
                  No tool execution latency rows recorded yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#18181B]/10 font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
                      <tr>
                        <th className="py-2.5">Tool</th>
                        <th className="py-2.5">Calls</th>
                        <th className="py-2.5">Avg ms</th>
                        <th className="py-2.5">Max ms</th>
                        <th className="py-2.5">Retries</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#18181B]/8">
                      {metrics.tool_breakdown.map((row) => (
                        <tr key={row.tool_name}>
                          <td className="py-2.5 font-mono font-medium text-[#7D5522]">
                            {row.tool_name}
                          </td>
                          <td className="py-2.5 font-mono tabular-nums text-[#18181B]">{row.total_calls}</td>
                          <td className="py-2.5 font-mono tabular-nums text-[#18181B]">{row.avg_duration_ms}</td>
                          <td className="py-2.5 font-mono tabular-nums text-[#18181B]">{row.max_duration_ms}</td>
                          <td className="py-2.5 font-mono tabular-nums text-[#18181B]">{row.total_retries}</td>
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
              <h2 className="mb-3 font-serif text-base font-semibold text-[#18181B]">
                Top Audit Event Categories
              </h2>
              {metrics.event_breakdown.length === 0 ? (
                <p className="text-xs text-[#52525B]">No audit event volume yet.</p>
              ) : (
                <div className="space-y-2">
                  {metrics.event_breakdown.slice(0, 8).map((ev) => (
                    <div
                      key={ev.event_type}
                      className="flex items-center justify-between rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] px-3.5 py-2 text-xs"
                    >
                      <span className="font-mono text-[#18181B]">{ev.event_type}</span>
                      <span className="font-mono font-medium text-[#7D5522] tabular-nums">{ev.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 font-serif text-base font-semibold text-[#18181B]">
                <AlertTriangle className="h-4 w-4 text-[#9F2B2B]" />
                Error Tracking ({metrics.recent_failures.length})
              </h2>
              {metrics.recent_failures.length === 0 ? (
                <p className="text-xs text-[#52525B]">Zero failed tool executions recorded.</p>
              ) : (
                <div className="space-y-2">
                  {metrics.recent_failures.map((fail) => (
                    <div
                      key={fail.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#9F2B2B]/30 bg-[#9F2B2B]/[0.06] px-4 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-medium text-[#9F2B2B]">{fail.tool_name}</span>
                        <p className="mt-0.5 truncate text-[#7F1D1D]">{fail.error_message}</p>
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
