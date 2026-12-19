import { useEffect, useState } from "react";
import { RefreshCw, ScrollText, Search, X } from "lucide-react";
import {
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { api, ApiError } from "../services/apiClient";
import type { AuditLog } from "../types/api";

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const [search, setSearch] = useState("");
  const [resourceType, setResourceType] = useState("all");
  const [actorType, setActorType] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listAuditLogs({
        search,
        resource_type: resourceType,
        actor_type: actorType,
      });
      setLogs(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load audit logs.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [resourceType, actorType]);

  return (
    <div>
      <PageHeader
        eyebrow="Compliance & Traceability"
        title="Immutable Audit Logs"
        subtitle="Chronological trail of authentication, LangGraph agent transitions, tool invocations, and HITL approvals."
        actions={
          <button
            onClick={() => void loadLogs()}
            className="flex items-center gap-1.5 rounded-lg border border-[#18181B]/14 bg-[#FCFBF7] px-3 py-2 text-xs font-medium text-[#18181B] transition hover:border-[#9A6B2F]/55 hover:bg-[#EFEAE0]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        }
      />
      <ErrorBanner message={error} />

      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void loadLogs()}
              placeholder="Search event type, actor email, or resource ID..."
              className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] py-2 pl-9 pr-3 text-xs text-[#18181B] outline-none focus:border-[#9A6B2F]"
            />
          </div>
          <select
            value={resourceType}
            onChange={(e) => setResourceType(e.target.value)}
            className="rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 text-xs text-[#18181B]"
          >
            <option value="all">All Resources</option>
            <option value="request">Request</option>
            <option value="workflow">Workflow</option>
            <option value="approval">Approval</option>
            <option value="tool">Tool</option>
            <option value="knowledge">Knowledge</option>
            <option value="user">User</option>
            <option value="api">API Security</option>
          </select>
          <select
            value={actorType}
            onChange={(e) => setActorType(e.target.value)}
            className="rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 text-xs text-[#18181B]"
          >
            <option value="all">All Actors</option>
            <option value="user">User</option>
            <option value="agent">AI Agent</option>
            <option value="system">System</option>
          </select>
          <button
            onClick={() => void loadLogs()}
            className="rounded-lg border border-[#18181B]/16 bg-[#EFEAE0] px-3.5 py-2 text-xs font-medium text-[#18181B] hover:border-[#9A6B2F]"
          >
            Filter
          </button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-5">
            <LoadingState label="Loading audit log records..." />
          </div>
        ) : logs.length === 0 ? (
          <EmptyState
            icon={<ScrollText className="h-5 w-5" />}
            title="No audit logs found"
            description="Adjust filters or perform platform actions to inspect audited records."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#18181B]/10 bg-[#EFEAE0]/70 font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Event Type</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Resource</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#18181B]/8">
                {logs.map((ev) => (
                  <tr
                    key={ev.id}
                    onClick={() => setSelected(ev)}
                    className="cursor-pointer transition-colors hover:bg-[#EFEAE0]/45"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-[#52525B] tabular-nums">
                      {new Date(ev.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono font-medium text-[#7D5522]">
                      {ev.event_type}
                    </td>
                    <td className="px-4 py-3 text-[#18181B]">
                      <span className="font-mono text-[11px] text-[#52525B]">
                        [{ev.actor_type}]
                      </span>{" "}
                      {ev.actor_email || "-"}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#52525B]">
                      {ev.resource_type}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={ev.status} />
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 font-mono text-[11px] text-[#52525B]">
                      {JSON.stringify(ev.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4 backdrop-blur-[2px]">
          <div className="paper-surface w-full max-w-lg rounded-xl border border-[#18181B]/16 bg-[#FCFBF7] p-6 text-xs shadow-paper">
            <div className="mb-4 flex items-center justify-between border-b border-[#18181B]/10 pb-3">
              <span className="font-mono text-sm font-semibold text-[#7D5522]">
                {selected.event_type}
              </span>
              <button
                onClick={() => setSelected(null)}
                className="rounded-lg p-1 text-[#52525B] hover:bg-[#EFEAE0] hover:text-[#18181B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-4 space-y-2 rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3.5 text-[#52525B]">
              <p>
                Actor: <span className="font-mono text-[#18181B]">{selected.actor_email || selected.actor_type}</span>
              </p>
              <p>
                Resource: <span className="font-mono text-[#18181B]">{selected.resource_type} ({selected.resource_id || "n/a"})</span>
              </p>
              <p>
                Correlation ID: <span className="font-mono text-[#7D5522]">{selected.correlation_id || "n/a"}</span>
              </p>
              <p>
                Timestamp: <span className="font-mono text-[#52525B]">{new Date(selected.created_at).toISOString()}</span>
              </p>
            </div>
            <pre className="max-h-64 overflow-auto rounded-lg border border-[#18181B]/12 bg-[#F6F3EC] p-3.5 font-mono text-[11px] leading-relaxed text-[#2E6F5E]">
              {JSON.stringify(selected.details, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
