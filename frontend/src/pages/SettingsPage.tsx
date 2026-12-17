import React, { useEffect, useState } from "react";
import { CheckCircle2, Cpu, Database, KeyRound, Lock, Shield, Trash2, UserPlus, Users } from "lucide-react";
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
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration & Security"
        title="Platform Settings & Governance"
        subtitle="Workspace security posture, AI runtime diagnostics, synthetic dataset controls, and Admin RBAC governance."
        actions={
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-slate-300">
              <KeyRound className="h-3.5 w-3.5 text-blue-400" />
              JWT + Server RBAC
            </span>
          </div>
        }
      />

      <ErrorBanner message={error} />
      {notice && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 shadow-glass">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-blue-500/30 bg-blue-500/15 text-blue-400">
                <Shield className="h-3.5 w-3.5" />
              </span>
              Active Session & Security
            </h2>
            <StatusBadge value={user?.role || "viewer"} />
          </div>

          <div className="space-y-2.5 rounded-xl border border-white/[0.06] bg-[#080D18]/80 p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Principal</span>
              <strong className="truncate font-medium text-slate-100">{user?.full_name}</strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Account Email</span>
              <span className="truncate font-mono text-[11px] text-blue-300">{user?.email}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Account State</span>
              <StatusBadge value={user?.is_active !== false ? "active" : "failed"} />
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5">
                <Lock className="h-3 w-3 text-violet-400" />
                Authorization
              </span>
              <span className="text-slate-300">Enforced by FastAPI RBAC</span>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                <Cpu className="h-3.5 w-3.5" />
              </span>
              AI Runtime & LLM Config
            </h2>
            {aiHealth && <StatusBadge value={aiHealth.ai_mode} />}
          </div>

          {aiHealth ? (
            <div className="space-y-3 text-xs">
              <div className="space-y-2 rounded-xl border border-white/[0.06] bg-[#080D18]/80 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">OpenAI Key Status</span>
                  <span
                    className={`font-mono text-[11px] font-medium ${
                      aiHealth.openai_configured ? "text-emerald-300" : "text-amber-300"
                    }`}
                  >
                    {aiHealth.openai_configured ? "Configured" : "Not Configured"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Chat Model</span>
                  <span className="font-mono text-[11px] text-slate-200">{aiHealth.chat_model}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Embeddings</span>
                  <span className="font-mono text-[11px] text-slate-200">{aiHealth.embedding_model}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Strict Live Mode</span>
                  <span className="font-mono text-[11px] text-slate-300">
                    {aiHealth.strict_mode ? "Enabled" : "Fallback Allowed"}
                  </span>
                </div>
              </div>
              {isAdmin && (
                <button
                  onClick={() => void handleVerifyAi()}
                  disabled={verifyingAi}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-blue-500/40 bg-blue-500/15 px-3 py-2 text-xs font-semibold text-blue-200 transition hover:bg-blue-500/25 disabled:opacity-50"
                >
                  {verifyingAi ? "Verifying..." : "Verify Live OpenAI"}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="skeleton-shimmer h-20 rounded-xl" />
              <p className="text-xs text-slate-500">Loading AI configuration...</p>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-violet-500/30 bg-violet-500/15 text-violet-400">
                <Database className="h-3.5 w-3.5" />
              </span>
              Synthetic Demo Controls
            </h2>
            <span className="rounded-md border border-violet-500/30 bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] uppercase text-violet-300">
              is_demo=true
            </span>
          </div>

          <p className="mb-4 rounded-xl border border-white/[0.06] bg-[#080D18]/80 p-3.5 text-xs leading-relaxed text-slate-400">
            Seeded demonstration records carry explicit{" "}
            <code className="font-mono text-violet-300">is_demo=true</code> attribution so live telemetry and customer workflows stay isolated.
          </p>

          {isAdmin ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                onClick={() => void handleSeedDemo()}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-3 py-2.5 text-xs font-semibold text-white shadow-glowViolet transition hover:brightness-110"
              >
                Seed Demo Data
              </button>
              <button
                onClick={() => void handleClearDemo()}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Demo
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-xs text-slate-400">
              Administrator role required to seed or clear synthetic demo data.
            </div>
          )}
        </Card>
      </div>

      {isAdmin ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="p-5">
            <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-100">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-blue-500/30 bg-blue-500/15 text-blue-400">
                <UserPlus className="h-3.5 w-3.5" />
              </span>
              Provision User
            </h2>
            <p className="mb-4 text-xs text-slate-400">
              Create an operator, approver, viewer, or admin account with backend password policy enforcement.
            </p>
            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.09] bg-[#080D18] px-3 py-2.5 text-slate-100 outline-none transition focus:border-blue-500/60"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  placeholder="user@forgeops.io"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.09] bg-[#080D18] px-3 py-2.5 text-slate-100 outline-none transition focus:border-blue-500/60"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Password (min 8 chars, upper+lower+digit)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.09] bg-[#080D18] px-3 py-2.5 text-slate-100 outline-none transition focus:border-blue-500/60"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  RBAC Role
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full rounded-xl border border-white/[0.09] bg-[#080D18] px-3 py-2.5 text-slate-100 outline-none transition focus:border-blue-500/60"
                >
                  <option value="operator">Operator</option>
                  <option value="approver">Approver</option>
                  <option value="viewer">Viewer</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-3 py-2.5 font-semibold text-white shadow-glowBlue transition hover:brightness-110"
              >
                Create User
              </button>
            </form>
          </Card>

          <Card className="overflow-hidden lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-5 py-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Users className="h-4 w-4 text-blue-400" />
                Platform Users ({users.length})
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                Admin Governance
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.07] bg-white/[0.02] text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">User</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">RBAC Role</th>
                    <th className="px-4 py-3 text-right font-medium">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {users.map((u) => (
                    <tr key={u.id} className="transition hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-100">{u.full_name}</p>
                        <p className="font-mono text-[11px] text-slate-400">{u.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={u.is_active ? "active" : "failed"} />
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={u.role}
                          disabled={u.id === user?.id || busyUserId === u.id}
                          onChange={(e) =>
                            void handleRoleChange(u.id, e.target.value as UserRole)
                          }
                          className="rounded-lg border border-white/[0.09] bg-[#080D18] px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-blue-500/60 disabled:opacity-60"
                        >
                          <option value="admin">admin</option>
                          <option value="approver">approver</option>
                          <option value="operator">operator</option>
                          <option value="viewer">viewer</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={u.id === user?.id || busyUserId === u.id}
                          onClick={() => void handleToggleStatus(u)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-40 ${
                            u.is_active
                              ? "border-rose-500/40 bg-rose-500/12 text-rose-300 hover:bg-rose-500/20"
                              : "border-emerald-500/40 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20"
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
      ) : (
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-300">
              <Lock className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                User Governance Restricted
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                User provisioning, RBAC role edits, and account deactivation require the{" "}
                <span className="font-mono text-violet-300">admin</span> role. Your current role is{" "}
                <span className="font-mono text-slate-200">{user?.role || "viewer"}</span>.
              </p>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
