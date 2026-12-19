import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Database,
  KeyRound,
  Lock,
  LogOut,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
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

function getRoleSummary(role?: UserRole): string {
  switch (role) {
    case "admin":
      return "Full governance, user provisioning, and HITL approval execution.";
    case "approver":
      return "Authorized to approve or reject paused HITL workflows.";
    case "operator":
      return "Can submit requests, run AI workflows, and manage knowledge docs. Cannot approve/reject sensitive gates.";
    default:
      return "Read-only operational visibility.";
  }
}

export function SettingsPage() {
  const { user, logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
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
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#18181B]/14 bg-[#FCFBF7] px-3 py-1 font-mono text-[11px] font-medium text-[#52525B]">
              <KeyRound className="h-3.5 w-3.5 text-[#9A6B2F]" />
              JWT + Server RBAC
            </span>
          </div>
        }
      />

      <ErrorBanner message={error} />
      {notice && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[#2E6F5E]/35 bg-[#2E6F5E]/10 px-4 py-3 text-xs text-[#1D4E42]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2E6F5E]" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="p-5" data-testid="settings-account-card">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-serif text-base font-semibold text-[#18181B]">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[#9A6B2F]/30 bg-[#F6F1E5] text-[#9A6B2F]">
                <Shield className="h-3.5 w-3.5" />
              </span>
              Account &amp; Active Session
            </h2>
            <StatusBadge value={user?.role || "viewer"} />
          </div>

          <div className="space-y-2.5 rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#52525B]">Principal</span>
              <strong className="truncate font-medium text-[#18181B]">{user?.full_name}</strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#52525B]">Current Email</span>
              <span className="truncate font-mono text-[11px] text-[#7D5522]">{user?.email}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#52525B]">Current Role</span>
              <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#18181B]">
                {user?.role || "viewer"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#52525B]">Session Auth</span>
              <span className="font-mono text-[11px] text-[#2E6F5E]">
                Signed JWT Bearer (Revocable)
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#52525B]">Account State</span>
              <StatusBadge value={user?.is_active !== false ? "active" : "failed"} />
            </div>
            {user?.created_at && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#52525B]">Member Since</span>
                <span className="font-mono text-[11px] text-[#52525B] tabular-nums">
                  {new Date(user.created_at).toLocaleDateString()}
                </span>
              </div>
            )}
            <div className="border-t border-[#18181B]/10 pt-2.5 text-[11px] leading-relaxed text-[#52525B]">
              <span className="inline-flex items-center gap-1.5 text-[#18181B]">
                <Lock className="h-3 w-3 shrink-0 text-[#9A6B2F]" />
                {getRoleSummary(user?.role)}
              </span>
            </div>
          </div>

          <button
            type="button"
            data-testid="settings-logout-button"
            onClick={async () => {
              await logout();
              navigate("/login", { replace: true });
            }}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#9F2B2B]/40 bg-[#9F2B2B]/[0.07] px-3 py-2 text-xs font-semibold text-[#9F2B2B] transition hover:bg-[#9F2B2B]/14"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-serif text-base font-semibold text-[#18181B]">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[#2E6F5E]/30 bg-[#2E6F5E]/10 text-[#2E6F5E]">
                <Cpu className="h-3.5 w-3.5" />
              </span>
              AI Runtime &amp; LLM Config
            </h2>
            {aiHealth && <StatusBadge value={aiHealth.ai_mode} />}
          </div>

          {aiHealth ? (
            <div className="space-y-3 text-xs">
              <div className="space-y-2 rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#52525B]">OpenAI Key Status</span>
                  <span
                    className={`font-mono text-[11px] font-medium ${
                      aiHealth.openai_configured ? "text-[#2E6F5E]" : "text-[#7D5522]"
                    }`}
                  >
                    {aiHealth.openai_configured ? "Configured" : "Not Configured"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#52525B]">Chat Model</span>
                  <span className="font-mono text-[11px] text-[#18181B]">{aiHealth.chat_model}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#52525B]">Embeddings</span>
                  <span className="font-mono text-[11px] text-[#18181B]">{aiHealth.embedding_model}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#52525B]">Strict Live Mode</span>
                  <span className="font-mono text-[11px] text-[#52525B]">
                    {aiHealth.strict_mode ? "Enabled" : "Fallback Allowed"}
                  </span>
                </div>
              </div>
              {isAdmin && (
                <button
                  onClick={() => void handleVerifyAi()}
                  disabled={verifyingAi}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#9A6B2F] bg-[#F6F1E5] px-3 py-2 text-xs font-semibold text-[#7D5522] transition hover:bg-[#EFE5D1] disabled:opacity-50"
                >
                  {verifyingAi ? "Verifying..." : "Verify Live OpenAI"}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="skeleton-shimmer h-20 rounded-lg" />
              <p className="text-xs text-[#52525B]">Loading AI configuration...</p>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-serif text-base font-semibold text-[#18181B]">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[#9A6B2F]/30 bg-[#F6F1E5] text-[#9A6B2F]">
                <Database className="h-3.5 w-3.5" />
              </span>
              Synthetic Demo Controls
            </h2>
            <span className="rounded border border-[#9A6B2F]/35 bg-[#F6F1E5] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#7D5522]">
              is_demo=true
            </span>
          </div>

          <p className="mb-4 rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3.5 text-xs leading-relaxed text-[#52525B]">
            Seeded demonstration records carry explicit{" "}
            <code className="font-mono text-[#7D5522]">is_demo=true</code> attribution so live telemetry and customer workflows stay isolated.
          </p>

          {isAdmin ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                onClick={() => void handleSeedDemo()}
                className="rounded-lg border border-[#9A6B2F] bg-[#9A6B2F] px-3 py-2.5 text-xs font-semibold text-[#FCFBF7] transition hover:bg-[#7D5522]"
              >
                Seed Demo Data
              </button>
              <button
                onClick={() => void handleClearDemo()}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#9F2B2B]/40 bg-[#9F2B2B]/[0.07] px-3 py-2.5 text-xs font-semibold text-[#9F2B2B] transition hover:bg-[#9F2B2B]/14"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Demo
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] px-3 py-2.5 text-xs text-[#52525B]">
              Administrator role required to seed or clear synthetic demo data.
            </div>
          )}
        </Card>
      </div>

      {isAdmin ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="p-5">
            <h2 className="mb-1 flex items-center gap-2 font-serif text-base font-semibold text-[#18181B]">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[#9A6B2F]/30 bg-[#F6F1E5] text-[#9A6B2F]">
                <UserPlus className="h-3.5 w-3.5" />
              </span>
              Provision User
            </h2>
            <p className="mb-4 text-xs text-[#52525B]">
              Create an operator, approver, viewer, or admin account with backend password policy enforcement.
            </p>
            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#18181B]">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 text-[#18181B] outline-none transition focus:border-[#9A6B2F]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#18181B]">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  placeholder="user@forgeops.io"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 font-mono text-[#18181B] outline-none transition focus:border-[#9A6B2F]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#18181B]">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Password (min 8 chars, upper+lower+digit)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 text-[#18181B] outline-none transition focus:border-[#9A6B2F]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#18181B]">
                  RBAC Role
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-3 py-2 text-[#18181B] outline-none transition focus:border-[#9A6B2F]"
                >
                  <option value="operator">Operator</option>
                  <option value="approver">Approver</option>
                  <option value="viewer">Viewer</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg border border-[#18181B] bg-[#18181B] px-3 py-2.5 font-semibold text-[#FCFBF7] transition hover:border-[#9A6B2F] hover:bg-[#9A6B2F]"
              >
                Create User
              </button>
            </form>
          </Card>

          <Card className="overflow-hidden lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#18181B]/10 px-5 py-3.5">
              <div className="flex items-center gap-2 font-serif text-base font-semibold text-[#18181B]">
                <Users className="h-4 w-4 text-[#9A6B2F]" />
                Platform Users ({users.length})
              </div>
              <span className="font-mono text-[11px] text-[#52525B]">
                Admin Governance
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#18181B]/10 bg-[#EFEAE0]/70 font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
                  <tr>
                    <th className="px-4 py-3 font-medium">User</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">RBAC Role</th>
                    <th className="px-4 py-3 text-right font-medium">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#18181B]/8">
                  {users.map((u) => (
                    <tr key={u.id} className="transition hover:bg-[#EFEAE0]/45">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#18181B]">{u.full_name}</p>
                        <p className="font-mono text-[11px] text-[#52525B]">{u.email}</p>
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
                          className="rounded border border-[#18181B]/16 bg-[#F6F3EC] px-2.5 py-1.5 font-mono text-xs text-[#18181B] outline-none focus:border-[#9A6B2F] disabled:opacity-50"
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
                          className={`rounded border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-40 ${
                            u.is_active
                              ? "border-[#9F2B2B]/40 bg-[#9F2B2B]/[0.07] text-[#9F2B2B] hover:bg-[#9F2B2B]/14"
                              : "border-[#2E6F5E]/40 bg-[#2E6F5E]/10 text-[#2E6F5E] hover:bg-[#2E6F5E]/20"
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
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#9A6B2F]/35 bg-[#F6F1E5] text-[#9A6B2F]">
              <Lock className="h-4 w-4" />
            </span>
            <div>
              <h3 className="font-serif text-base font-semibold text-[#18181B]">
                Admin Account Management Restricted
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#52525B]">
                User provisioning, RBAC role edits, and account deactivation are restricted strictly to authorized{" "}
                <span className="font-mono text-[#7D5522]">admin</span> accounts on the backend. Your current role is{" "}
                <span className="font-mono text-[#18181B]">{user?.role || "viewer"}</span>. To sign in as Owner/Admin or switch accounts, use{" "}
                <span className="font-medium text-[#18181B]">Logout</span> above.
              </p>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
