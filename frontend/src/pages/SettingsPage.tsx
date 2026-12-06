import React, { useEffect, useState } from "react";
import { Cpu, Database, Shield, Trash2, UserPlus } from "lucide-react";
import {
  Card,
  ErrorBanner,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { api, ApiError } from "../services/apiClient";
import type { User, UserRole } from "../types/api";

export function SettingsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const isAdmin = user?.role === "admin";

  const [users, setUsers] = useState<User[]>([]);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("operator");
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [aiHealth, setAiHealth] = useState<{
    openai_configured: boolean;
    ai_mode: string;
    strict_mode: boolean;
    chat_model: string;
    embedding_model: string;
  } | null>(null);
  const [verifyingAi, setVerifyingAi] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSettingsData = async () => {
    try {
      const ai = await api.getAiHealth();
      setAiHealth(ai);
    } catch {
      // Ignore if endpoint unavailable
    }
    if (!isAdmin) return;
    try {
      setUsers(await api.listUsers());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load users.");
    }
  };

  useEffect(() => {
    void loadSettingsData();
  }, [isAdmin]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.createUser({
        email: newEmail,
        full_name: newName,
        password: newPassword,
        role: newRole,
      });
      setNewEmail("");
      setNewName("");
      setNewPassword("");
      setNotice("User provisioned successfully.");
      notify("User provisioned successfully.", "success");
      await loadSettingsData();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to create user.";
      setError(msg);
      notify(msg, "error");
    }
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setError(null);
    setBusyUserId(userId);
    try {
      await api.updateUserRole(userId, role);
      notify(`Updated role to ${role}`, "success");
      await loadSettingsData();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Role update failed.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleStatus = async (target: User) => {
    setError(null);
    setBusyUserId(target.id);
    try {
      const updated = await api.updateUserStatus(target.id, !target.is_active);
      notify(
        `${updated.email} ${updated.is_active ? "activated" : "deactivated"}`,
        "info"
      );
      await loadSettingsData();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Status update failed.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleVerifyAi = async () => {
    setVerifyingAi(true);
    setError(null);
    try {
      const res = await api.verifyAiConnectivity();
      if (res.status === "connected") {
        notify("Live OpenAI LLM & Embeddings verified.", "success");
        setNotice("Live OpenAI LLM & Embeddings verified.");
      } else {
        notify(res.detail || `AI verify status: ${res.status}`, "info");
        setNotice(res.detail || `AI check result: ${res.status}`);
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "AI verification failed.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setVerifyingAi(false);
    }
  };

  const handleSeedDemo = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.seedDemo();
      setNotice(res.message);
      notify(res.message, "success");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to seed demo data.";
      setError(msg);
      notify(msg, "error");
    }
  };

  const handleClearDemo = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.clearDemo();
      const msg = `Cleared demo records (requests: ${res.requests_deleted}, workflows: ${res.workflows_deleted}). Live records untouched.`;
      setNotice(msg);
      notify(msg, "info");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to clear demo data.";
      setError(msg);
      notify(msg, "error");
    }
  };

  return (
    <div>
      <PageHeader
        title="Platform Settings & Governance"
        subtitle="Account identity, AI runtime diagnostics, demo dataset controls, and Admin RBAC management."
      />
      <ErrorBanner message={error} />
      {notice && (
        <div className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Shield className="h-4 w-4 text-cyan-400" />
            Active Session Identity
          </h2>
          <div className="space-y-2 text-xs text-slate-300">
            <p>
              Name: <strong className="text-slate-100">{user?.full_name}</strong>
            </p>
            <p>
              Email: <span className="font-mono text-cyan-300">{user?.email}</span>
            </p>
            <p className="flex items-center gap-2">
              RBAC Role: <StatusBadge value={user?.role || "viewer"} />
            </p>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Cpu className="h-4 w-4 text-emerald-400" />
            AI Runtime & OpenAI Status
          </h2>
          {aiHealth ? (
            <div className="space-y-2 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <span>Mode:</span>
                <StatusBadge value={aiHealth.ai_mode} />
              </div>
              <p className="font-mono text-[11px] text-slate-400">
                Chat: {aiHealth.chat_model} · Emb: {aiHealth.embedding_model}
              </p>
              {isAdmin && (
                <button
                  onClick={() => void handleVerifyAi()}
                  disabled={verifyingAi}
                  className="mt-2 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-50"
                >
                  {verifyingAi ? "Verifying..." : "Verify Live OpenAI"}
                </button>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">Loading AI configuration...</p>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Database className="h-4 w-4 text-violet-400" />
            Synthetic Demo Dataset Controls
          </h2>
          <p className="mb-4 text-xs text-slate-400">
            Demo records are explicitly tagged <code className="text-violet-300">is_demo=true</code> and separated from live executions.
          </p>
          {isAdmin ? (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void handleSeedDemo()}
                className="rounded-lg bg-violet-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-violet-400"
              >
                Seed Demo Data
              </button>
              <button
                onClick={() => void handleClearDemo()}
                className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Demo
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Administrator role required to seed or clear demo data.
            </p>
          )}
        </Card>
      </div>

      {isAdmin && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="p-5">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-200">
              <UserPlus className="h-4 w-4 text-cyan-400" />
              Provision User
            </h2>
            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#080B11] px-3 py-2 text-slate-100"
              />
              <input
                type="email"
                required
                placeholder="user@forgeops.io"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#080B11] px-3 py-2 text-slate-100"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Password (min 8 chars, upper+lower+digit)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#080B11] px-3 py-2 text-slate-100"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="w-full rounded-lg border border-slate-800 bg-[#080B11] px-3 py-2 text-slate-100"
              >
                <option value="operator">Operator</option>
                <option value="approver">Approver</option>
                <option value="viewer">Viewer</option>
                <option value="admin">Admin</option>
              </select>
              <button
                type="submit"
                className="w-full rounded-lg bg-cyan-500 px-3 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Create User
              </button>
            </form>
          </Card>

          <Card className="overflow-hidden lg:col-span-2">
            <div className="border-b border-slate-800 px-5 py-3 text-sm font-semibold text-slate-200">
              Platform Users ({users.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-[#0B0F17] text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">User</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">RBAC Role</th>
                    <th className="px-4 py-2.5 text-right">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-200">{u.full_name}</p>
                        <p className="font-mono text-[11px] text-slate-500">{u.email}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge value={u.is_active ? "active" : "failed"} />
                      </td>
                      <td className="px-4 py-2.5">
                        <select
                          value={u.role}
                          disabled={u.id === user?.id || busyUserId === u.id}
                          onChange={(e) =>
                            void handleRoleChange(u.id, e.target.value as UserRole)
                          }
                          className="rounded border border-slate-800 bg-[#080B11] px-2 py-1 text-xs text-slate-200 disabled:opacity-60"
                        >
                          <option value="admin">admin</option>
                          <option value="approver">approver</option>
                          <option value="operator">operator</option>
                          <option value="viewer">viewer</option>
                        </select>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={u.id === user?.id || busyUserId === u.id}
                          onClick={() => void handleToggleStatus(u)}
                          className={`rounded border px-2.5 py-1 text-[11px] font-medium disabled:opacity-40 ${
                            u.is_active
                              ? "border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                          }`}
                        >
                          {u.is_active ? "Deactivate" : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
