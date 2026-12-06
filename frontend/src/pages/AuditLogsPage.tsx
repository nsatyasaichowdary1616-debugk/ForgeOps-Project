import { useEffect, useState } from "react";
import { RefreshCw, Search, X } from "lucide-react";
import {
  Card,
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
        title="Immutable Audit Logs"
        subtitle="Cryptographically ordered trail of user authentication, AI agent transitions, tool calls, and approvals."
        actions={
          <button
            onClick={() => void loadLogs()}
            className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0F141E] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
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
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void loadLogs()}
              placeholder="Search event type, actor email, or resource ID..."
              className="w-full rounded-lg border border-slate-800 bg-[#080B11] py-2 pl-9 pr-3 text-xs text-slate-100 outline-none focus:border-cyan-500/60"
            />
          </div>
          <select
            value={resourceType}
            onChange={(e) => setResourceType(e.target.value)}
            className="rounded-lg border border-slate-800 bg-[#080B11] px-3 py-2 text-xs text-slate-200"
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
            className="rounded-lg border border-slate-800 bg-[#080B11] px-3 py-2 text-xs text-slate-200"
          >
            <option value="all">All Actors</option>
            <option value="user">User</option>
            <option value="agent">AI Agent</option>
            <option value="system">System</option>
          </select>
          <button
            onClick={() => void loadLogs()}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            Filter
          </button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <LoadingState label="Loading audit log records..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-[#0B0F17] text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Event Type</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Resource</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {logs.map((ev) => (
                  <tr
                    key={ev.id}
                    onClick={() => setSelected(ev)}
                    className="cursor-pointer hover:bg-slate-800/30"
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-400">
                      {new Date(ev.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-cyan-300">
                      {ev.event_type}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">
                      <span className="font-mono text-[11px] text-slate-500">
                        [{ev.actor_type}]
                      </span>{" "}
                      {ev.actor_email || "-"}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">
                      {ev.resource_type}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge value={ev.status} />
                    </td>
                    <td className="max-w-xs truncate px-4 py-2.5 font-mono text-[11px] text-slate-400">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-[#0F141E] p-6 text-xs">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-mono text-sm font-semibold text-cyan-300">
                {selected.event_type}
              </span>
              <button
                onClick={() => setSelected(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-4 space-y-1.5 text-slate-300">
              <p>
                Actor: <span className="font-mono">{selected.actor_email || selected.actor_type}</span>
              </p>
              <p>
                Resource: <span className="font-mono">{selected.resource_type} ({selected.resource_id || "n/a"})</span>
              </p>
              <p>
                Correlation ID: <span className="font-mono">{selected.correlation_id || "n/a"}</span>
              </p>
              <p>
                Timestamp: <span className="font-mono">{new Date(selected.created_at).toISOString()}</span>
              </p>
            </div>
            <pre className="max-h-64 overflow-auto rounded-lg border border-slate-800 bg-[#080B11] p-3 font-mono text-[11px] text-emerald-300">
              {JSON.stringify(selected.details, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
