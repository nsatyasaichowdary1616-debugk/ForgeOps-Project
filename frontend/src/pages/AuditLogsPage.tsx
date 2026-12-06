import { useEffect, useState } from "react";
import { Search } from "lucide-react";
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
                  <tr key={ev.id} className="hover:bg-slate-800/20">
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
    </div>
  );
}
