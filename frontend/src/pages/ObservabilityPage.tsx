import { useEffect, useState } from "react";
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
  ErrorBanner,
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
    void (async () => {
      try {
        setMetrics(await api.getObservabilityMetrics());
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : "Failed to load observability."
        );
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return <LoadingState label="Aggregating observability telemetry..." />;
  }

  return (
    <div>
      <PageHeader
        title="Observability & Reliability"
        subtitle="Execution durations, retry attempts, failure tracking, and audit event volume."
      />
      <ErrorBanner message={error} />

      {metrics && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs text-slate-400">Tool Success Rate</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-emerald-300">
                {metrics.execution_metrics.success_rate_pct}%
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-400">Avg Tool Latency</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-cyan-300">
                {metrics.execution_metrics.avg_duration_ms} ms
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-400">Total Retry Attempts</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-amber-300">
                {metrics.execution_metrics.total_retries}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-400">Avg Workflow Steps</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-100">
                {metrics.avg_workflow_steps}
              </p>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-4 text-sm font-semibold text-slate-200">
                Tool Call Breakdown
              </h2>
              {metrics.tool_breakdown.length === 0 ? (
                <p className="text-xs text-slate-500">No tool telemetry yet.</p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={metrics.tool_breakdown}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                      <XAxis dataKey="tool_name" stroke="#64748B" fontSize={10} />
                      <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0F141E",
                          borderColor: "#1E293B",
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
              <h2 className="mb-4 text-sm font-semibold text-slate-200">
                Tool Latency & Retry Matrix
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2">Tool</th>
                      <th className="py-2">Calls</th>
                      <th className="py-2">Avg ms</th>
                      <th className="py-2">Max ms</th>
                      <th className="py-2">Retries</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {metrics.tool_breakdown.map((row) => (
                      <tr key={row.tool_name}>
                        <td className="py-2.5 font-mono text-cyan-300">
                          {row.tool_name}
                        </td>
                        <td className="py-2.5 font-mono">{row.total_calls}</td>
                        <td className="py-2.5 font-mono">{row.avg_duration_ms}</td>
                        <td className="py-2.5 font-mono">{row.max_duration_ms}</td>
                        <td className="py-2.5 font-mono">{row.total_retries}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <Card className="p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-200">
              Error Tracking ({metrics.recent_failures.length})
            </h2>
            {metrics.recent_failures.length === 0 ? (
              <p className="text-xs text-slate-500">Zero failed tool executions recorded.</p>
            ) : (
              <div className="space-y-2">
                {metrics.recent_failures.map((fail) => (
                  <div
                    key={fail.id}
                    className="flex items-center justify-between rounded-lg border border-rose-500/20 bg-rose-500/5 px-4 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-mono text-rose-300">{fail.tool_name}</span>
                      <p className="mt-0.5 text-slate-300">{fail.error_message}</p>
                    </div>
                    <StatusBadge value={fail.status} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
