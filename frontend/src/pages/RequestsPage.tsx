import React, { useEffect, useState } from "react";
import {
  Ban,
  Inbox,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import {
  Card,
  DataOriginBadge,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { api, ApiError } from "../services/apiClient";
import type { OperationalRequest } from "../types/api";

function getProgressPct(status: string): number {
  switch (status) {
    case "submitted":
      return 15;
    case "triaging":
    case "investigating":
      return 40;
    case "awaiting_approval":
      return 62;
    case "executing":
      return 82;
    case "completed":
    case "rejected":
    case "cancelled":
    case "failed":
      return 100;
    default:
      return 25;
  }
}

export function RequestsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canSubmit = user?.role !== "viewer";
  const [items, setItems] = useState<OperationalRequest[]>([]);
  const [selected, setSelected] = useState<OperationalRequest | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingReq, setEditingReq] = useState<OperationalRequest | null>(null);
  const [cancellingReq, setCancellingReq] = useState<OperationalRequest | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("incident");
  const [priority, setPriority] = useState("high");
  const [targetService, setTargetService] = useState("payments-api");
  const [submitting, setSubmitting] = useState(false);

  const [editCategory, setEditCategory] = useState("incident");
  const [editPriority, setEditPriority] = useState("high");
  const [editService, setEditService] = useState("");

  const canModifyRequest = (req: OperationalRequest) =>
    canSubmit &&
    req.status === "submitted" &&
    (user?.role === "admin" || req.submitted_by === user?.id);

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
      notify(`Created request ${created.request_code}`, "success");
      await fetchRequests();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to create request.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (req: OperationalRequest) => {
    setEditingReq(req);
    setEditCategory(req.category);
    setEditPriority(req.priority);
    setEditService(req.target_service || "");
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReq) return;
    setSubmitting(true);
    setError(null);
    try {
      const updated = await api.updateRequest(editingReq.id, {
        category: editCategory,
        priority: editPriority,
        target_service: editService || undefined,
      });
      setEditingReq(null);
      setSelected(updated);
      notify(`Updated ${updated.request_code}`, "success");
      await fetchRequests();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to update request.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancellingReq) return;
    setSubmitting(true);
    setError(null);
    try {
      const updated = await api.updateRequest(cancellingReq.id, {
        cancel: true,
        reason: cancelReason.trim() || "Cancelled by requester.",
      });
      setCancellingReq(null);
      setCancelReason("");
      setSelected(updated);
      notify(`Cancelled ${updated.request_code}`, "info");
      await fetchRequests();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to cancel request.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunWorkflow = async (reqId: string) => {
    setRunningId(reqId);
    setError(null);
    try {
      const wf = await api.runWorkflow(reqId);
      notify(`Workflow ${wf.thread_id}: ${wf.status.replace(/_/g, " ")}`, "success");
      await fetchRequests();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Workflow execution failed.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Operations Intake"
        title="Operational Requests"
        subtitle="Submit, filter, and orchestrate enterprise operational requests through stateful LangGraph execution."
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={() => void fetchRequests()}
              className="flex items-center gap-1.5 rounded-lg border border-[#18181B]/14 bg-[#FCFBF7] px-3 py-2 text-xs font-medium text-[#18181B] transition hover:border-[#9A6B2F]/55 hover:bg-[#EFEAE0]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            {canSubmit && (
              <button
                onClick={() => setShowModal(true)}
                className="flex items-center gap-1.5 rounded-lg border border-[#9A6B2F] bg-[#9A6B2F] px-3.5 py-2 text-xs font-medium text-[#FCFBF7] transition hover:bg-[#7D5522]"
              >
                <Plus className="h-4 w-4" />
                New Request
              </button>
            )}
          </div>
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
              onKeyDown={(e) => e.key === "Enter" && void fetchRequests()}
              placeholder="Search code, title, or target service..."
              className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] py-2 pl-9 pr-3 text-xs text-[#18181B] outline-none focus:border-[#9A6B2F]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 text-xs text-[#18181B]"
          >
            <option value="all">All Statuses</option>
            <option value="submitted">Submitted</option>
            <option value="awaiting_approval">Awaiting Approval</option>
            <option value="completed">Completed</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
            <option value="failed">Failed</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 text-xs text-[#18181B]"
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <button
            onClick={() => void fetchRequests()}
            className="rounded-lg border border-[#18181B]/16 bg-[#EFEAE0] px-3.5 py-2 text-xs font-medium text-[#18181B] hover:border-[#9A6B2F]"
          >
            Apply
          </button>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="overflow-hidden lg:col-span-2">
          {loading ? (
            <div className="p-5">
              <LoadingState label="Loading requests..." />
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Inbox className="h-5 w-5" />}
              title="No operational requests found"
              description="Adjust your filters or submit a new operational request to trigger AI investigation."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#18181B]/10 bg-[#EFEAE0]/70 font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
                  <tr>
                    <th className="px-4 py-3">Request</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#18181B]/8">
                  {items.map((req) => (
                    <tr
                      key={req.id}
                      onClick={() => setSelected(req)}
                      className={`cursor-pointer transition-colors hover:bg-[#EFEAE0]/45 ${
                        selected?.id === req.id ? "bg-[#F6F1E5]" : ""
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-medium text-[#7D5522]">
                            {req.request_code}
                          </span>
                          <DataOriginBadge isDemo={req.is_demo} />
                        </div>
                        <p className="mt-0.5 font-medium text-[#18181B]">
                          {req.title}
                        </p>
                        {req.target_service && (
                          <p className="mt-0.5 font-mono text-[10px] text-[#52525B]">
                            svc: {req.target_service}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 capitalize text-[#52525B]">
                        {req.category}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={req.priority} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={req.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canModifyRequest(req) && (
                            <>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditModal(req);
                                }}
                                title="Edit request"
                                className="rounded-md border border-[#18181B]/14 bg-[#F6F3EC] p-1.5 text-[#18181B] hover:border-[#9A6B2F]"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCancellingReq(req);
                                }}
                                title="Cancel request"
                                className="rounded-md border border-[#9F2B2B]/35 bg-[#9F2B2B]/[0.06] p-1.5 text-[#9F2B2B] hover:bg-[#9F2B2B]/14"
                              >
                                <Ban className="h-3 w-3" />
                              </button>
                            </>
                          )}
                          {canSubmit &&
                            (req.status === "submitted" || req.status === "failed") && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleRunWorkflow(req.id);
                                }}
                                disabled={runningId === req.id}
                                className="inline-flex items-center gap-1 rounded-md border border-[#9A6B2F] bg-[#9A6B2F] px-2.5 py-1 text-[11px] font-medium text-[#FCFBF7] transition hover:bg-[#7D5522] disabled:opacity-50"
                              >
                                <Play className="h-3 w-3" />
                                {runningId === req.id ? "Running..." : "Run AI"}
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Inspector Panel */}
        <Card className="p-5">
          {!selected ? (
            <EmptyState
              icon={<Sparkles className="h-5 w-5" />}
              title="Request Inspector"
              description="Select a row from the requests table to inspect its AI summary and lifecycle timeline."
            />
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#18181B]/10 pb-3">
                <span className="font-mono text-xs font-medium text-[#7D5522]">
                  {selected.request_code}
                </span>
                <StatusBadge value={selected.status} />
              </div>

              <div>
                <h3 className="font-serif text-base font-semibold text-[#18181B]">
                  {selected.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#52525B]">
                  {selected.description}
                </p>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase text-[#52525B] tabular-nums">
                  <span>Workflow Progress</span>
                  <span>{getProgressPct(selected.status)}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFEAE0]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      selected.status === "completed"
                        ? "bg-[#2E6F5E]"
                        : selected.status === "failed" || selected.status === "rejected"
                          ? "bg-[#9F2B2B]"
                          : selected.status === "awaiting_approval"
                            ? "bg-[#9A6B2F]"
                            : "bg-[#18181B]"
                    }`}
                    style={{ width: `${getProgressPct(selected.status)}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2 rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3 text-[11px] text-[#52525B]">
                <span>
                  Service:{" "}
                  <strong className="font-mono text-[#18181B]">
                    {selected.target_service || "auto"}
                  </strong>
                </span>
                <span>·</span>
                <span className="capitalize">Category: {selected.category}</span>
                <span>·</span>
                <span className="capitalize">Priority: {selected.priority}</span>
              </div>

              {selected.ai_summary && (
                <div className="rounded-lg border border-[#9A6B2F]/35 bg-[#F6F1E5] p-3.5">
                  <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7D5522]">
                    <Sparkles className="h-3.5 w-3.5 text-[#9A6B2F]" />
                    AI Summary
                  </div>
                  <p className="text-xs leading-relaxed text-[#18181B]">
                    {selected.ai_summary}
                  </p>
                </div>
              )}

              <div>
                <h4 className="mb-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                  Workflow History
                </h4>
                <div className="space-y-2.5">
                  {selected.workflow_history.map((entry, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge value={entry.status} />
                        <span className="font-mono text-[10px] text-[#52525B]">
                          {new Date(entry.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[#18181B]">{entry.note}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-[#52525B]">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4 backdrop-blur-[2px]">
          <div className="paper-surface w-full max-w-lg rounded-xl border border-[#18181B]/16 bg-[#FCFBF7] p-6 shadow-paper">
            <div className="mb-4 flex items-center justify-between border-b border-[#18181B]/10 pb-3">
              <h2 className="font-serif text-lg font-semibold text-[#18181B]">
                Submit Operational Request
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-[#52525B] hover:bg-[#EFEAE0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              <div>
                <label className="mb-1.5 block font-medium text-[#18181B]">Title</label>
                <input
                  required
                  minLength={5}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Elevated 502 errors on payments-api"
                  className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 text-[#18181B] outline-none focus:border-[#9A6B2F]"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block font-medium text-[#18181B]">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-2.5 py-2 text-[#18181B]"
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
                  <label className="mb-1.5 block font-medium text-[#18181B]">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-2.5 py-2 text-[#18181B]"
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block font-medium text-[#18181B]">Service</label>
                  <input
                    value={targetService}
                    onChange={(e) => setTargetService(e.target.value)}
                    placeholder="payments-api"
                    className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-2.5 py-2 font-mono text-[#18181B]"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block font-medium text-[#18181B]">Description</label>
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe symptoms, error codes, and impacted scope..."
                  className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 text-[#18181B] outline-none focus:border-[#9A6B2F]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-[#18181B]/16 px-3.5 py-2 text-[#52525B] hover:bg-[#EFEAE0]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg border border-[#9A6B2F] bg-[#9A6B2F] px-4 py-2 font-medium text-[#FCFBF7] hover:bg-[#7D5522] disabled:opacity-50"
                >
                  {submitting ? "Submitting..." : "Submit Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4 backdrop-blur-[2px]">
          <div className="paper-surface w-full max-w-md rounded-xl border border-[#18181B]/16 bg-[#FCFBF7] p-6 shadow-paper">
            <h2 className="mb-4 font-serif text-lg font-semibold text-[#18181B]">
              Edit {editingReq.request_code}
            </h2>
            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              <div>
                <label className="mb-1.5 block font-medium text-[#18181B]">Category</label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 text-[#18181B]"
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
                <label className="mb-1.5 block font-medium text-[#18181B]">Priority</label>
                <select
                  value={editPriority}
                  onChange={(e) => setEditPriority(e.target.value)}
                  className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 text-[#18181B]"
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block font-medium text-[#18181B]">Target Service</label>
                <input
                  value={editService}
                  onChange={(e) => setEditService(e.target.value)}
                  placeholder="payments-api"
                  className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 font-mono text-[#18181B]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingReq(null)}
                  className="rounded-lg border border-[#18181B]/16 px-3.5 py-2 text-[#52525B] hover:bg-[#EFEAE0]"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg border border-[#9A6B2F] bg-[#9A6B2F] px-4 py-2 font-medium text-[#FCFBF7] hover:bg-[#7D5522] disabled:opacity-50"
                >
                  {submitting ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Modal */}
      {cancellingReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4 backdrop-blur-[2px]">
          <div className="paper-surface w-full max-w-md rounded-xl border border-[#18181B]/16 bg-[#FCFBF7] p-6 shadow-paper">
            <h2 className="mb-2 font-serif text-lg font-semibold text-[#18181B]">
              Cancel {cancellingReq.request_code}
            </h2>
            <p className="mb-4 text-xs text-[#52525B]">
              Cancelling marks this request permanently as <code className="font-mono text-[#9F2B2B]">cancelled</code>.
            </p>
            <form onSubmit={handleConfirmCancel} className="space-y-4 text-xs">
              <input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation (optional)..."
                className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 text-[#18181B]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancellingReq(null)}
                  className="rounded-lg border border-[#18181B]/16 px-3.5 py-2 text-[#52525B] hover:bg-[#EFEAE0]"
                >
                  Keep Request
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg border border-[#9F2B2B] bg-[#9F2B2B] px-4 py-2 font-medium text-[#FCFBF7] hover:bg-[#7F1D1D] disabled:opacity-50"
                >
                  {submitting ? "Cancelling..." : "Confirm Cancel"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
