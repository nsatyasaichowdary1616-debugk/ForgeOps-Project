import React, { useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { AstrolabeDivider, ErrorBanner, GeometricEmblem } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { ApiError } from "../services/apiClient";

const DEMO_VIEWER_EMAIL =
  import.meta.env.VITE_DEMO_VIEWER_EMAIL || "recruiter@demo-portfolio.dev";
const DEMO_VIEWER_PASSWORD =
  import.meta.env.VITE_DEMO_VIEWER_PASSWORD || "DemoReview#2026";

/** Ultra-lightweight static schematic preview inside the login card (zero runtime overhead). */
function StaticWorkflowSchematic() {
  return (
    <div
      data-testid="login-static-preview"
      className="mt-4 rounded-lg border border-[#18181B]/12 bg-[#F6F3EC] p-3"
    >
      <div className="mb-2 flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
        <span>Orchestration Preview</span>
        <span className="text-[#2E6F5E]">Unlocked After Sign-In</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#18181B]">
        {["01 Intake", "02 Investigate", "03 RAG", "04 Policy"].map((stage, i) => (
          <React.Fragment key={stage}>
            <span className="rounded border border-[#18181B]/12 bg-[#FCFBF7] px-1.5 py-0.5">
              {stage}
            </span>
            {i < 3 && <ArrowRight className="h-2.5 w-2.5 text-[#9A6B2F]" />}
          </React.Fragment>
        ))}
        <ArrowRight className="h-2.5 w-2.5 text-[#9A6B2F]" />
        <span className="rounded border border-[#9A6B2F]/40 bg-[#F6F1E5] px-1.5 py-0.5 text-[#7D5522]">
          05 HITL Gate
        </span>
        <ArrowRight className="h-2.5 w-2.5 text-[#2E6F5E]" />
        <span className="rounded border border-[#2E6F5E]/35 bg-[#2E6F5E]/10 px-1.5 py-0.5 text-[#2E6F5E]">
          06–08 Commit
        </span>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<"email" | "password" | null>(
    null
  );

  const handleCopy = async (field: "email" | "password", text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Clipboard API may be unavailable in headless environments
    }
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleFillAndSignIn = async () => {
    setMode("login");
    setEmail(DEMO_VIEWER_EMAIL);
    setPassword(DEMO_VIEWER_PASSWORD);
    setError(null);
    setSubmitting(true);
    try {
      await login(DEMO_VIEWER_EMAIL, DEMO_VIEWER_PASSWORD);
      navigate("/", { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Demo viewer sign-in failed. Confirm demo bootstrap configuration."
      );
    } finally {
      setSubmitting(false);
    }
  };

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
      setError(err instanceof ApiError ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F3EC] text-[#18181B]">
      {/* Quiet Utilitarian Top Bar */}
      <header className="border-b border-[#18181B]/12 bg-[#FCFBF7]/90 px-4 py-3 sm:px-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <GeometricEmblem className="h-7 w-7" />
            <div className="flex items-baseline gap-2.5">
              <span className="font-serif text-base font-semibold tracking-tight text-[#18181B]">
                FORGEOPS
              </span>
              <span className="hidden font-mono text-[11px] uppercase tracking-[0.14em] text-[#52525B] sm:inline">
                Multi-Agent Workflow Orchestration
              </span>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2E6F5E]/30 bg-[#2E6F5E]/10 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-[#2E6F5E]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#2E6F5E]" />
            ENV: SANDBOX
          </span>
        </div>
      </header>

      {/* Focused Editorial Product Sign-In */}
      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-[460px]">
          <div className="paper-surface rounded-xl border border-[#18181B]/14 bg-[#FCFBF7] p-6 shadow-paper sm:p-8">
            <div className="flex items-center gap-3">
              <GeometricEmblem className="h-10 w-10 shrink-0" />
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#9A6B2F]">
                  Archival Control Console
                </p>
                <h1 className="font-serif text-2xl font-semibold text-[#18181B]">
                  Sign in to ForgeOps
                </h1>
              </div>
            </div>

            <StaticWorkflowSchematic />

            <AstrolabeDivider label="Recruiter Access" />

            {/* Scannable Recruiter Demo Access Card */}
            <div
              data-testid="recruiter-demo-card"
              className="mb-5 rounded-lg border border-[#9A6B2F]/35 bg-[#F6F1E5] p-3.5"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7D5522]">
                  <KeyRound className="h-3 w-3 text-[#9A6B2F]" />
                  Recruiter Demo Access
                </span>
                <span className="rounded border border-[#2E6F5E]/30 bg-[#2E6F5E]/10 px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase text-[#2E6F5E]">
                  Read-Only Viewer
                </span>
              </div>

              <div className="space-y-1.5 font-mono text-[11px] tabular-nums">
                <div className="flex items-center justify-between gap-2 rounded border border-[#18181B]/10 bg-[#FCFBF7] px-2.5 py-1.5">
                  <span className="truncate text-[#18181B]">
                    <span className="text-[#52525B]">Email: </span>
                    {DEMO_VIEWER_EMAIL}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy("email", DEMO_VIEWER_EMAIL)}
                    aria-label="Copy demo email"
                    className="shrink-0 text-[#52525B] hover:text-[#9A6B2F]"
                  >
                    {copiedField === "email" ? (
                      <Check className="h-3.5 w-3.5 text-[#2E6F5E]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 rounded border border-[#18181B]/10 bg-[#FCFBF7] px-2.5 py-1.5">
                  <span className="truncate text-[#18181B]">
                    <span className="text-[#52525B]">Pass: </span>
                    {DEMO_VIEWER_PASSWORD}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy("password", DEMO_VIEWER_PASSWORD)}
                    aria-label="Copy demo password"
                    className="shrink-0 text-[#52525B] hover:text-[#9A6B2F]"
                  >
                    {copiedField === "password" ? (
                      <Check className="h-3.5 w-3.5 text-[#2E6F5E]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="button"
                data-testid="recruiter-fill-signin"
                disabled={submitting}
                onClick={() => void handleFillAndSignIn()}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-[#18181B] bg-[#18181B] px-3 py-2 text-xs font-medium text-[#FCFBF7] transition hover:border-[#9A6B2F] hover:bg-[#9A6B2F] disabled:opacity-50"
              >
                Fill &amp; Sign In
              </button>
            </div>

            {/* Mode Switch */}
            <div className="mb-4 grid grid-cols-2 rounded-lg border border-[#18181B]/12 bg-[#EFEAE0] p-1">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`rounded-md py-1.5 text-xs font-medium transition ${
                  mode === "login"
                    ? "bg-[#FCFBF7] text-[#18181B] shadow-sm"
                    : "text-[#52525B] hover:text-[#18181B]"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setMode("register")}
                className={`rounded-md py-1.5 text-xs font-medium transition ${
                  mode === "register"
                    ? "bg-[#FCFBF7] text-[#18181B] shadow-sm"
                    : "text-[#52525B] hover:text-[#18181B]"
                }`}
              >
                Register Operator
              </button>
            </div>

            <ErrorBanner message={error} />

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "register" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#18181B]">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Jordan Vance"
                      className="w-full rounded-lg border border-[#18181B]/16 bg-[#FCFBF7] py-2 pl-9 pr-3 text-sm text-[#18181B] outline-none transition focus:border-[#9A6B2F] focus:ring-2 focus:ring-[#9A6B2F]/15"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-[#18181B]">
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@forgeops.io"
                    className="w-full rounded-lg border border-[#18181B]/16 bg-[#FCFBF7] py-2 pl-9 pr-3 font-mono text-sm text-[#18181B] outline-none transition focus:border-[#9A6B2F] focus:ring-2 focus:ring-[#9A6B2F]/15"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#18181B]">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-[#18181B]/16 bg-[#FCFBF7] py-2 pl-9 pr-3 text-sm text-[#18181B] outline-none transition focus:border-[#9A6B2F] focus:ring-2 focus:ring-[#9A6B2F]/15"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg border border-[#9A6B2F] bg-[#9A6B2F] px-4 py-2.5 text-sm font-medium text-[#FCFBF7] transition hover:bg-[#7D5522] disabled:opacity-50"
              >
                {submitting
                  ? "Authenticating..."
                  : mode === "login"
                    ? "Sign In to Command Center"
                    : "Create Operator Account"}
              </button>
            </form>

            <div className="mt-5 border-t border-[#18181B]/10 pt-3.5 text-[11px] leading-relaxed text-[#52525B]">
              <p className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2E6F5E]" />
                <span>
                  <strong className="font-medium text-[#18181B]">
                    Read-only sandbox:
                  </strong>{" "}
                  Demo viewer credentials unlock full inspection across Command Center,
                  the interactive LangGraph Chain Canvas, RAG citations, and Audit Logs
                  while keeping write actions &amp; HITL approvals RBAC-protected.
                </span>
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
