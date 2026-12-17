import { useEffect, useState } from "react";
import { Info, Lock, Play, ShieldAlert, Wrench } from "lucide-react";
import {
  Card,
  DataOriginBadge,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  SimulatedBadge,
  StatusBadge,
} from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { api, ApiError } from "../services/apiClient";
import type {
  IncidentTicket,
  ToolCatalogItem,
  ToolExecution,
} from "../types/api";

const DEFAULT_ARGS: Record<string, string> = {
  service_health_check: JSON.stringify({ service_name: "payments-api" }, null, 2),
  application_log_search: JSON.stringify(
    { service_name: "payments-api", level: "ERROR", limit: 5 },
    null,
    2
  ),
  operational_status_check: JSON.stringify({ environment: "production" }, null, 2),
  incident_ticket_create: JSON.stringify(
    {
      title: "Manual SRE Escalation",
      description: "Investigating elevated error budget burn on payments-api.",
      service_name: "payments-api",
      severity: "high",
    },
    null,
    2
  ),
  incident_ticket_update: JSON.stringify(
    { ticket_number: "INC-000000", status: "mitigated", resolution_note: "Mitigated." },
    null,
    2
  ),
  notification_dispatch: JSON.stringify(
    {
      channel: "slack",
      recipient: "#sre-alerts",
      subject: "ForgeOps Status Update",
      message: "Manual verification notification from Tool Execution Center.",
      severity: "info",
    },
    null,
    2
  ),
};

export function IntegrationsPage() {
  const { user } = useAuth();
  const [tools, setTools] = useState<ToolCatalogItem[]>([]);
  const [selectedTool, setSelectedTool] = useState<ToolCatalogItem | null>(null);
  const [argsJson, setArgsJson] = useState("{}");
  const [lastResult, setLastResult] = useState<ToolExecution | null>(null);
  const [executions, setExecutions] = useState<ToolExecution[]>([]);
  const [incidents, setIncidents] = useState<IncidentTicket[]>([]);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [catalog, execRes, incRes] = await Promise.all([
        api.listTools(signal),
        api.listToolExecutions(signal),
        api.listIncidents(signal),
      ]);
      if (signal?.aborted) return;
      setTools(catalog);
      setExecutions(execRes.items);
      setIncidents(incRes);
      if (catalog.length > 0 && !selectedTool) {
        setSelectedTool(catalog[0]);
        setArgsJson(DEFAULT_ARGS[catalog[0].name] || "{}");
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      setError(err instanceof ApiError ? err.message : "Failed to load tools.");
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal);
    return () => controller.abort();
  }, []);

  const handleSelectTool = (tool: ToolCatalogItem) => {
    setSelectedTool(tool);
    setArgsJson(DEFAULT_ARGS[tool.name] || "{}");
    setLastResult(null);
    setError(null);
  };

  const handleExecute = async () => {
    if (!selectedTool) return;
    setRunning(true);
    setError(null);
    try {
      const parsed = JSON.parse(argsJson);
      const res = await api.executeTool(selectedTool.name, parsed);
      setLastResult(res);
      await loadAll();
    } catch (err) {
      if (err instanceof SyntaxError) {
        setError("Invalid JSON arguments payload.");
      } else {
        setError(err instanceof ApiError ? err.message : "Tool execution failed.");
      }
    } finally {
      setRunning(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Allowlisted Tool Adapters"
        title="Tool Execution Center & Integrations"
        subtitle="Strict schema-validated enterprise adapters with RBAC risk-tier governance and execution telemetry."
        actions={<SimulatedBadge label="Simulated Operations Adapter" />}
      />

      {/* Explicit Honest Simulation Notice */}
      <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div>
          <strong className="font-semibold text-amber-100">
            Simulated Enterprise Adapters Active:
          </strong>{" "}
          Telemetry checks, log search, incident tickets, and notification dispatches run through{" "}
          <code className="font-mono text-amber-100">SimulatedOperationsAdapter</code> and PostgreSQL/SQLite tables. No real external Slack, PagerDuty, or Jira APIs are called.
        </div>
      </div>

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState label="Loading tool adapters..." />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Catalog */}
            <Card className="divide-y divide-white/[0.06] overflow-hidden">
              {tools.map((tool) => (
                <button
                  key={tool.name}
                  onClick={() => handleSelectTool(tool)}
                  className={`block w-full p-4 text-left transition-colors hover:bg-white/[0.04] ${
                    selectedTool?.name === tool.name ? "bg-blue-500/[0.09]" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-mono text-xs font-medium text-blue-300">
                      <Wrench className="h-3.5 w-3.5" />
                      {tool.name}
                    </span>
                    <StatusBadge value={tool.risk_level} />
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400">{tool.description}</p>
                  <div className="mt-2 flex items-center gap-2 text-[10px] font-mono text-slate-500">
                    <span>adapter: simulated</span>
                    {tool.requires_approval_in_workflow && (
                      <>
                        <span>·</span>
                        <span className="text-amber-300">workflow HITL gate</span>
                      </>
                    )}
                  </div>
                </button>
              ))}
            </Card>

            {/* Runner */}
            <Card className="p-5 lg:col-span-2">
              {selectedTool && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                    <div>
                      <h2 className="font-mono text-sm font-semibold text-slate-50">
                        {selectedTool.name}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {selectedTool.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <SimulatedBadge label="Simulated" />
                      <StatusBadge value={selectedTool.risk_level} />
                    </div>
                  </div>

                  {selectedTool.risk_level === "write" &&
                    user?.role !== "admin" &&
                    user?.role !== "approver" && (
                      <div className="flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                        <Lock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        <span>
                          Direct WRITE tool invocation requires Approver or Admin role (or an approved LangGraph workflow).
                        </span>
                      </div>
                    )}

                  <div>
                    <label className="mb-1.5 block font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      JSON Arguments
                    </label>
                    <textarea
                      rows={6}
                      value={argsJson}
                      onChange={(e) => setArgsJson(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.08] bg-[#060911] p-3.5 font-mono text-xs text-slate-100 outline-none focus:border-blue-500/60"
                    />
                  </div>

                  <button
                    onClick={() => void handleExecute()}
                    disabled={running || user?.role === "viewer"}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-violet-500 px-4 py-2.5 text-xs font-semibold text-white shadow-glowBlue transition hover:brightness-110 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {running ? "Executing..." : "Run Allowlisted Tool"}
                  </button>

                  {lastResult && (
                    <div className="rounded-xl border border-white/[0.08] bg-[#060911]/90 p-4 text-xs">
                      <div className="mb-2.5 flex items-center justify-between">
                        <span className="font-mono text-slate-300">
                          Result ({lastResult.duration_ms} ms · retries {lastResult.retry_attempt})
                        </span>
                        <StatusBadge value={lastResult.status} />
                      </div>
                      <pre className="max-h-60 overflow-auto font-mono text-[11px] leading-relaxed text-emerald-300">
                        {JSON.stringify(
                          lastResult.result || { error: lastResult.error_message },
                          null,
                          2
                        )}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">
                  Incident Tickets ({incidents.length})
                </h3>
                <SimulatedBadge label="Simulated ITSM" />
              </div>
              {incidents.length === 0 ? (
                <EmptyState
                  icon={<ShieldAlert className="h-5 w-5" />}
                  title="No incident tickets"
                  description="Approved critical/high incident workflows or incident_ticket_create runs appear here."
                />
              ) : (
                <div className="space-y-2.5">
                  {incidents.map((inc) => (
                    <div
                      key={inc.id}
                      className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#060911]/85 p-3 text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-blue-300">
                            {inc.ticket_number}
                          </span>
                          <DataOriginBadge isDemo={inc.is_demo} />
                        </div>
                        <p className="mt-1 truncate font-medium text-slate-200">{inc.title}</p>
                        <p className="font-mono text-[11px] text-slate-500">{inc.service_name}</p>
                      </div>
                      <StatusBadge value={inc.status} />
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h3 className="mb-3 text-sm font-semibold text-slate-100">
                Recent Tool Executions ({executions.length})
              </h3>
              {executions.length === 0 ? (
                <EmptyState
                  icon={<Wrench className="h-5 w-5" />}
                  title="No tool executions yet"
                  description="Run any allowlisted tool above to capture telemetry."
                />
              ) : (
                <div className="space-y-2">
                  {executions.slice(0, 8).map((ex) => (
                    <div
                      key={ex.id}
                      className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#060911]/85 px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-mono text-slate-100">{ex.tool_name}</span>
                        <p className="font-mono text-[11px] text-slate-500">
                          {ex.duration_ms} ms · retries {ex.retry_attempt}
                        </p>
                      </div>
                      <StatusBadge value={ex.status} />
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
