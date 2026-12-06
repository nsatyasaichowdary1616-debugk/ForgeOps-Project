import React, { useState } from "react";
import { Cpu, Lock, Mail, User as UserIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { ErrorBanner } from "../components/ui";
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
    <div className="flex min-h-screen items-center justify-center bg-[#080B11] px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0F141E] p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-wide text-slate-100">
              FORGEOPS
            </h1>
            <p className="text-xs text-slate-400">
              Intelligence That Moves Operations Forward
            </p>
          </div>
        </div>

        <div className="mb-6 flex rounded-lg border border-slate-800 bg-[#080B11] p-1">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
              mode === "login"
                ? "bg-[#151B28] text-slate-100"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
              mode === "register"
                ? "bg-[#151B28] text-slate-100"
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
                  className="w-full rounded-lg border border-slate-800 bg-[#080B11] py-2 pl-9 pr-3 text-sm text-slate-100 outline-none focus:border-cyan-500/60"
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
                className="w-full rounded-lg border border-slate-800 bg-[#080B11] py-2 pl-9 pr-3 text-sm text-slate-100 outline-none focus:border-cyan-500/60"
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
                className="w-full rounded-lg border border-slate-800 bg-[#080B11] py-2 pl-9 pr-3 text-sm text-slate-100 outline-none focus:border-cyan-500/60"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-50"
          >
            {submitting
              ? "Authenticating..."
              : mode === "login"
                ? "Sign In to Command Center"
                : "Create Operator Account"}
          </button>
        </form>
      </div>
    </div>
  );
}
