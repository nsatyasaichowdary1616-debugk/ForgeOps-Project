import React, { useEffect, useState } from "react";
import { Play, Plus, Search, Sparkles } from "lucide-react";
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
import type { OperationalRequest } from "../types/api";

export function RequestsPage() {
  const { user } = useAuth();
  const canSubmit = user?.role !== "viewer";
  const [items, setItems] = useState<OperationalRequest[]>([]);
  const [selected, setSelected] = useState<OperationalRequest | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("incident");
  const [priority, setPriority] = useState("high");
  const [targetService, setTargetService] = useState("payments-api");
  const [submitting, setSubmitting] = useState(false);

  const fetchRequests = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listRequests({
        search,
        status: statusFilter,
        priority: priorityFilter,
      });
      setItems(res.items);
      if (selected) {
        const refreshed = res.items.find((r) => r.id === selected.id) || null;
        setSelected(refreshed);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load requests.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchRequests();
  }, [statusFilter, priorityFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createRequest({
        title,
        description,
        category,
        priority,
        target_service: targetService || undefined,
      });
      setTitle("");
      setDescription("");
      setShowModal(false);
      setSelected(created);
      await fetchRequests();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create request.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunWorkflow = async (reqId: string) => {
    setRunningId(reqId);
    setError(null);
    try {
      await api.runWorkflow(reqId);
      await fetchRequests();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Workflow execution failed.");
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Operational Requests"
        subtitle="Submit, filter, and orchestrate enterprise operational requests through LangGraph."
        actions={
          canSubmit && (
            <button
              onClick={() => setShowModal(true)}
              className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <Plus className="h-4 w-4" />
              New Request
            </button>
          )
        }
      />

      <ErrorBanner message={error} />

      {/* Search & Filter Bar */}
      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void fetchRequests()}
              placeholder="Search code, title, or target service..."
              className="w-full rounded-lg border border-slate-800 bg-[#080B11] py-2 pl-9 pr-3 text-xs text-slate-100 outline-none focus:border-cyan-500/60"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-800 bg-[#080B11] px-3 py-2 text-xs text-slate-200"
          >
            <option value="all">All Statuses</option>
            <option value="submitted">Submitted</option>
            <option value="awaiting_approval">Awaiting Approval</option>
            <option value="completed">Completed</option>
            <option value="rejected">Rejected</option>
            <option value="failed">Failed</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="rounded-lg border border-slate-800 bg-[#080B11] px-3 py-2 text-xs text-slate-200"
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <button
            onClick={() => void fetchRequests()}
            className="rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            Apply
          </button>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Table */}
        <Card className="overflow-hidden lg:col-span-2">
          {loading ? (
            <LoadingState label="Loading requests..." />
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No operational requests match the current filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-[#0B0F17] text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Request</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {items.map((req) => (
                    <tr
                      key={req.id}
                      onClick={() => setSelected(req)}
                      className={`cursor-pointer transition-colors hover:bg-slate-800/30 ${
                        selected?.id === req.id ? "bg-cyan-500/5" : ""
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-cyan-300">
                            {req.request_code}
                          </span>
                          <DataOriginBadge isDemo={req.is_demo} />
                        </div>
                        <p className="mt-0.5 font-medium text-slate-200">
                          {req.title}
                        </p>
                      </td>
                      <td className="px-4 py-3 capitalize text-slate-400">
                        {req.category}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={req.priority} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={req.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canSubmit &&
                          (req.status === "submitted" || req.status === "failed") && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleRunWorkflow(req.id);
                              }}
                              disabled={runningId === req.id}
                              className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-50"
                            >
                              <Play className="h-3 w-3" />
                              {runningId === req.id ? "Running..." : "Run AI"}
                            </button>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Inspector Drawer */}
        <Card className="p-5">
          {!selected ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Select a request to inspect its AI summary and workflow history.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-cyan-300">
                  {selected.request_code}
                </span>
                <StatusBadge value={selected.status} />
              </div>
              <h3 className="text-sm font-semibold text-slate-100">
                {selected.title}
              </h3>
              <p className="text-xs leading-relaxed text-slate-400">
                {selected.description}
              </p>

              {selected.ai_summary && (
                <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/10 p-3">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Summary
                  </div>
                  <p className="text-xs text-slate-200">{selected.ai_summary}</p>
                </div>
              )}

              <div>
                <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Workflow History
                </h4>
                <div className="space-y-2">
                  {selected.workflow_history.map((entry, idx) => (
                    <div
                      key={idx}
                      className="rounded border border-slate-800 bg-[#080B11] p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <StatusBadge value={entry.status} />
                        <span className="font-mono text-[10px] text-slate-500">
                          {new Date(entry.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1.5 text-slate-300">{entry.note}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Actor: {entry.actor}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Submit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-[#0F141E] p-6">
            <h2 className="mb-4 text-base font-semibold text-slate-100">
              Submit Operational Request
            </h2>
            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              <div>
                <label className="mb-1 block text-slate-300">Title</label>
                <input
                  required
                  minLength={5}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Elevated 502 errors on payments-api"
                  className="w-full rounded-lg border border-slate-800 bg-[#080B11] px-3 py-2 text-slate-100"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-slate-300">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-[#080B11] px-2.5 py-2 text-slate-100"
                  >
                    <option value="incident">Incident</option>
                    <option value="infrastructure">Infrastructure</option>
                    <option value="deployment">Deployment</option>
                    <option value="security">Security</option>
                    <option value="access">Access</option>
                    <option value="compliance">Compliance</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-slate-300">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-[#080B11] px-2.5 py-2 text-slate-100"
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-slate-300">Service</label>
                  <input
                    value={targetService}
                    onChange={(e) => setTargetService(e.target.value)}
                    placeholder="payments-api"
                    className="w-full rounded-lg border border-slate-800 bg-[#080B11] px-2.5 py-2 text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Description</label>
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe symptoms, error codes, and impacted scope..."
                  className="w-full rounded-lg border border-slate-800 bg-[#080B11] px-3 py-2 text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-slate-700 px-3 py-2 text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  {submitting ? "Submitting..." : "Submit Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
