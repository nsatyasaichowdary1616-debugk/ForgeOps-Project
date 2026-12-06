import { useEffect, useState } from "react";
import { Play, Wrench } from "lucide-react";
import {
  Card,
  DataOriginBadge,
  ErrorBanner,
  LoadingState,
  PageHeader,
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

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [catalog, execRes, incRes] = await Promise.all([
        api.listTools(),
        api.listToolExecutions(),
        api.listIncidents(),
      ]);
      setTools(catalog);
      setExecutions(execRes.items);
      setIncidents(incRes);
      if (catalog.length > 0 && !selectedTool) {
        setSelectedTool(catalog[0]);
        setArgsJson(DEFAULT_ARGS[catalog[0].name] || "{}");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load tools.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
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
        title="Tool Execution Center & Integrations"
        subtitle="Allowlisted deterministic service adapters with RBAC risk-tier enforcement and execution telemetry."
      />
      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState label="Loading tool adapters..." />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Catalog */}
            <Card className="divide-y divide-slate-800/60 overflow-hidden">
              {tools.map((tool) => (
                <button
                  key={tool.name}
                  onClick={() => handleSelectTool(tool)}
                  className={`block w-full p-4 text-left hover:bg-slate-800/30 ${
                    selectedTool?.name === tool.name ? "bg-cyan-500/10" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-mono text-xs font-medium text-cyan-300">
                      <Wrench className="h-3.5 w-3.5" />
                      {tool.name}
                    </span>
                    <StatusBadge value={tool.risk_level} />
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400">{tool.description}</p>
                </button>
              ))}
            </Card>

            {/* Runner */}
            <Card className="p-5 lg:col-span-2">
              {selectedTool && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-mono text-sm font-semibold text-slate-100">
                        {selectedTool.name}
                      </h2>
                      <p className="text-xs text-slate-400">
                        {selectedTool.description}
                      </p>
                    </div>
                    <StatusBadge value={selectedTool.risk_level} />
                  </div>

                  {selectedTool.risk_level === "write" &&
                    user?.role !== "admin" &&
                    user?.role !== "approver" && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                        Direct WRITE tool invocation requires Approver or Admin role (or an approved LangGraph workflow).
                      </div>
                    )}

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
                      JSON Arguments
                    </label>
                    <textarea
                      rows={6}
                      value={argsJson}
                      onChange={(e) => setArgsJson(e.target.value)}
                      className="w-full rounded-lg border border-slate-800 bg-[#080B11] p-3 font-mono text-xs text-slate-100 outline-none focus:border-cyan-500/60"
                    />
                  </div>

                  <button
                    onClick={() => void handleExecute()}
                    disabled={running || user?.role === "viewer"}
                    className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {running ? "Executing..." : "Run Allowlisted Tool"}
                  </button>

                  {lastResult && (
                    <div className="rounded-lg border border-slate-800 bg-[#080B11] p-4 text-xs">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-mono text-slate-300">
                          Result ({lastResult.duration_ms} ms)
                        </span>
                        <StatusBadge value={lastResult.status} />
                      </div>
                      <pre className="max-h-56 overflow-auto font-mono text-[11px] text-emerald-300">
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

          {/* Incidents & Recent Tool Executions */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h3 className="mb-3 text-sm font-semibold text-slate-200">
                Incident Tickets ({incidents.length})
              </h3>
              {incidents.length === 0 ? (
                <p className="text-xs text-slate-500">No incident tickets created yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {incidents.map((inc) => (
                    <div
                      key={inc.id}
                      className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080B11] p-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-cyan-300">
                            {inc.ticket_number}
                          </span>
                          <DataOriginBadge isDemo={inc.is_demo} />
                        </div>
                        <p className="mt-1 font-medium text-slate-200">{inc.title}</p>
                        <p className="text-[11px] text-slate-500">{inc.service_name}</p>
                      </div>
                      <StatusBadge value={inc.status} />
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h3 className="mb-3 text-sm font-semibold text-slate-200">
                Recent Tool Executions ({executions.length})
              </h3>
              <div className="space-y-2">
                {executions.slice(0, 8).map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080B11] px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono text-slate-200">{ex.tool_name}</span>
                      <p className="font-mono text-[11px] text-slate-500">
                        {ex.duration_ms} ms · retries {ex.retry_attempt}
                      </p>
                    </div>
                    <StatusBadge value={ex.status} />
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
