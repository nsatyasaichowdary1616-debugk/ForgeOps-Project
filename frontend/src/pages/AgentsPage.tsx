import { useEffect, useState } from "react";
import { Bot } from "lucide-react";
import {
  Card,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { api, ApiError } from "../services/apiClient";
import type { AgentStatus } from "../types/api";

export function AgentsPage() {
  const [agents, setAgents] = useState<AgentStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        setAgents(await api.listAgents());
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Failed to load agents.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div>
      <PageHeader
        title="Specialized AI Agents"
        subtitle="Six deterministic LangGraph nodes coordinating intake, investigation, RAG knowledge, policy, execution, and reporting."
      />
      <ErrorBanner message={error} />
      {loading ? (
        <LoadingState label="Loading agent telemetry..." />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <Card key={agent.key} className="p-5">
              <div className="mb-3 flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
                    <Bot className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      {agent.name}
                    </h3>
                    <p className="text-[11px] text-slate-400">{agent.role}</p>
                  </div>
                </div>
                <StatusBadge value={agent.status} />
              </div>
              <p className="mb-4 text-xs leading-relaxed text-slate-300">
                {agent.description}
              </p>
              <div className="flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
                <span className="font-mono text-[11px] text-slate-500">
                  node: {agent.node_name}
                </span>
                <span className="font-mono text-cyan-300">
                  {agent.total_executions} executions
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
