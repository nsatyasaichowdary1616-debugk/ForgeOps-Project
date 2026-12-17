import React, { useState } from "react";
import { Cpu, Lock, Mail, ShieldCheck, Sparkles, User as UserIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ErrorBanner } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { ApiError } from "../services/apiClient";

export function LoginPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await register(email, fullName, password);
      }
      navigate("/", { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Authentication failed."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#060911] px-4 py-10">
      <div className="pointer-events-none absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-blue-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 right-1/4 h-96 w-96 rounded-full bg-violet-500/10 blur-3xl" />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/[0.09] bg-[#0C1220]/90 p-7 shadow-glass backdrop-blur-xl sm:p-8">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-blue-500/35 bg-gradient-to-br from-blue-500/20 to-violet-500/20 text-blue-300 shadow-glowBlue">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-wider text-slate-50">
                FORGEOPS
              </h1>
              <p className="text-xs text-slate-400">
                Intelligence That Moves Operations Forward
              </p>
            </div>
          </div>
          <span className="hidden items-center gap-1 rounded-full border border-violet-500/30 bg-violet-500/10 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-violet-300 sm:inline-flex">
            <Sparkles className="h-3 w-3" />
            AI Ops
          </span>
        </div>

        <div className="mb-6 grid grid-cols-2 rounded-xl border border-white/[0.08] bg-[#060911]/90 p-1">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`rounded-lg py-2 text-xs font-medium transition-all ${
              mode === "login"
                ? "bg-gradient-to-r from-blue-500/25 to-violet-500/20 text-slate-50 shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={`rounded-lg py-2 text-xs font-medium transition-all ${
              mode === "register"
                ? "bg-gradient-to-r from-blue-500/25 to-violet-500/20 text-slate-50 shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Register Operator
          </button>
        </div>

        <ErrorBanner message={error} />

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Full Name
              </label>
              <div className="relative">
                <UserIcon className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jordan Vance"
                  className="w-full rounded-xl border border-white/[0.08] bg-[#060911] py-2.5 pl-9 pr-3 text-sm text-slate-100 outline-none transition focus:border-blue-500/60 focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Work Email
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@forgeops.io"
                className="w-full rounded-xl border border-white/[0.08] bg-[#060911] py-2.5 pl-9 pr-3 text-sm text-slate-100 outline-none transition focus:border-blue-500/60 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Password
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-white/[0.08] bg-[#060911] py-2.5 pl-9 pr-3 text-sm text-slate-100 outline-none transition focus:border-blue-500/60 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-gradient-to-r from-blue-500 to-violet-500 px-4 py-2.5 text-sm font-semibold text-white shadow-glowBlue transition hover:brightness-110 disabled:opacity-50"
          >
            {submitting
              ? "Authenticating..."
              : mode === "login"
                ? "Sign In to Command Center"
                : "Create Operator Account"}
          </button>
        </form>

        <div className="mt-6 flex items-center justify-between border-t border-white/[0.06] pt-4 text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            JWT RBAC Governance
          </span>
          <span className="font-mono">LangGraph · pgvector</span>
        </div>
      </div>
    </div>
  );
}
