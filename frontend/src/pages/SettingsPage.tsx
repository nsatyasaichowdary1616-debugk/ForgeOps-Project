import React, { useEffect, useState } from "react";
import { Database, Shield, Trash2, UserPlus } from "lucide-react";
import {
  Card,
  ErrorBanner,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { api, ApiError } from "../services/apiClient";
import type { User, UserRole } from "../types/api";

export function SettingsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [users, setUsers] = useState<User[]>([]);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("operator");

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = async () => {
    if (!isAdmin) return;
    try {
      setUsers(await api.listUsers());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load users.");
    }
  };

  useEffect(() => {
    void loadUsers();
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
      await loadUsers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create user.");
    }
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setError(null);
    try {
      await api.updateUserRole(userId, role);
      await loadUsers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Role update failed.");
    }
  };

  const handleSeedDemo = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.seedDemo();
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to seed demo data.");
    }
  };

  const handleClearDemo = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.clearDemo();
      setNotice(
        `Cleared demo records (requests: ${res.requests_deleted}, workflows: ${res.workflows_deleted}). Live records untouched.`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to clear demo data.");
    }
  };

  return (
    <div>
      <PageHeader
        title="Platform Settings & Governance"
        subtitle="Account identity, synthetic demo data controls, and Admin RBAC management."
      />
      <ErrorBanner message={error} />
      {notice && (
        <div className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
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
            <Database className="h-4 w-4 text-violet-400" />
            Synthetic Demo Dataset Controls
          </h2>
          <p className="mb-4 text-xs text-slate-400">
            Demo records are explicitly tagged <code className="text-violet-300">is_demo=true</code> and separated from live operational executions.
          </p>
          {isAdmin ? (
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => void handleSeedDemo()}
                className="rounded-lg bg-violet-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-violet-400"
              >
                Seed Enterprise Demo Data
              </button>
              <button
                onClick={() => void handleClearDemo()}
                className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Demo Data Only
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
                placeholder="Password (min 8 chars)"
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
                          disabled={u.id === user?.id}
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
