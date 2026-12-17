import React from "react";
import { AlertCircle } from "lucide-react";

const STATUS_STYLES: Record<string, string> = {
  completed: "border-emerald-500/30 bg-emerald-500/12 text-emerald-300",
  approved: "border-emerald-500/30 bg-emerald-500/12 text-emerald-300",
  success: "border-emerald-500/30 bg-emerald-500/12 text-emerald-300",
  healthy: "border-emerald-500/30 bg-emerald-500/12 text-emerald-300",
  active: "border-emerald-500/30 bg-emerald-500/12 text-emerald-300",
  indexed: "border-emerald-500/30 bg-emerald-500/12 text-emerald-300",
  connected: "border-emerald-500/30 bg-emerald-500/12 text-emerald-300",
  llm_grounded: "border-violet-500/35 bg-violet-500/15 text-violet-300",
  extractive_grounded: "border-blue-500/35 bg-blue-500/15 text-blue-300",
  deterministic_fallback: "border-amber-500/30 bg-amber-500/12 text-amber-300",
  openai_live: "border-emerald-500/30 bg-emerald-500/12 text-emerald-300",
  awaiting_approval: "border-amber-500/35 bg-amber-500/12 text-amber-300",
  pending: "border-amber-500/35 bg-amber-500/12 text-amber-300",
  degraded: "border-amber-500/35 bg-amber-500/12 text-amber-300",
  high: "border-amber-500/35 bg-amber-500/12 text-amber-300",
  running: "border-blue-500/35 bg-blue-500/15 text-blue-300",
  triaging: "border-blue-500/35 bg-blue-500/15 text-blue-300",
  investigating: "border-violet-500/35 bg-violet-500/15 text-violet-300",
  executing: "border-blue-500/35 bg-blue-500/15 text-blue-300",
  submitted: "border-slate-500/30 bg-slate-500/12 text-slate-300",
  cancelled: "border-slate-500/30 bg-slate-500/12 text-slate-400",
  no_match: "border-slate-500/30 bg-slate-500/12 text-slate-300",
  low: "border-slate-500/30 bg-slate-500/12 text-slate-300",
  medium: "border-blue-500/30 bg-blue-500/12 text-blue-300",
  failed: "border-rose-500/35 bg-rose-500/12 text-rose-300",
  rejected: "border-rose-500/35 bg-rose-500/12 text-rose-300",
  critical: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  denied: "border-rose-500/35 bg-rose-500/12 text-rose-300",
  down: "border-rose-500/35 bg-rose-500/12 text-rose-300",
  write: "border-amber-500/35 bg-amber-500/12 text-amber-300",
  read: "border-blue-500/35 bg-blue-500/12 text-blue-300",
  admin: "border-violet-500/35 bg-violet-500/15 text-violet-300",
  approver: "border-blue-500/35 bg-blue-500/15 text-blue-300",
  operator: "border-emerald-500/30 bg-emerald-500/12 text-emerald-300",
  viewer: "border-slate-500/30 bg-slate-500/12 text-slate-300",
  simulated: "border-amber-500/35 bg-amber-500/12 text-amber-300",
};

const PULSE_STATES = new Set(["running", "triaging", "investigating", "executing", "awaiting_approval"]);

export function StatusBadge({ value }: { value: string }) {
  const key = value.toLowerCase();
  const cls =
    STATUS_STYLES[key] ||
    "border-slate-500/30 bg-slate-500/12 text-slate-300";
  const showDot = PULSE_STATES.has(key);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider ${cls}`}
    >
      {showDot && (
        <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
      )}
      {value.replace(/_/g, " ")}
    </span>
  );
}

export function DataOriginBadge({ isDemo }: { isDemo: boolean }) {
  return isDemo ? (
    <span className="inline-flex items-center rounded-md border border-violet-500/35 bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-violet-300">
      DEMO
    </span>
  ) : (
    <span className="inline-flex items-center rounded-md border border-blue-500/35 bg-blue-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-blue-300">
      LIVE
    </span>
  );
}

export function SimulatedBadge({ label = "Simulated Adapter" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-amber-300">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
      {label}
    </span>
  );
}

export function Card({
  children,
  className = "",
  interactive = false,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl border border-white/[0.08] bg-[#0C1220]/85 backdrop-blur-md shadow-glass ${
        interactive
          ? "cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400/35 hover:bg-[#11192C]/90"
          : ""
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  sublabel,
  icon,
  accent = "blue",
  onClick,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ReactNode;
  accent?: "blue" | "violet" | "emerald" | "amber" | "rose";
  onClick?: () => void;
}) {
  const accentRing: Record<string, string> = {
    blue: "hover:border-blue-500/40 hover:shadow-glowBlue",
    violet: "hover:border-violet-500/40 hover:shadow-glowViolet",
    emerald: "hover:border-emerald-500/40",
    amber: "hover:border-amber-500/40",
    rose: "hover:border-rose-500/40",
  };
  const iconBox: Record<string, string> = {
    blue: "border-blue-500/30 bg-blue-500/12 text-blue-400",
    violet: "border-violet-500/30 bg-violet-500/12 text-violet-400",
    emerald: "border-emerald-500/30 bg-emerald-500/12 text-emerald-400",
    amber: "border-amber-500/30 bg-amber-500/12 text-amber-400",
    rose: "border-rose-500/30 bg-rose-500/12 text-rose-400",
  };
  const valueTone: Record<string, string> = {
    blue: "text-slate-50",
    violet: "text-violet-200",
    emerald: "text-emerald-300",
    amber: "text-amber-300",
    rose: "text-rose-300",
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group w-full rounded-2xl border border-white/[0.08] bg-[#0C1220]/85 p-4 text-left backdrop-blur-md shadow-glass transition-all duration-200 hover:-translate-y-0.5 ${accentRing[accent]}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-400">{label}</span>
        <div
          className={`flex h-8 w-8 items-center justify-center rounded-xl border ${iconBox[accent]}`}
        >
          {icon}
        </div>
      </div>
      <div
        className={`mt-2.5 font-mono text-2xl font-semibold tabular-nums tracking-tight ${valueTone[accent]}`}
      >
        {value}
      </div>
      {sublabel && (
        <div className="mt-1 truncate text-[11px] text-slate-500 group-hover:text-slate-400">
          {sublabel}
        </div>
      )}
    </button>
  );
}

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
}: {
  title: string;
  subtitle: string;
  eyebrow?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && (
          <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-blue-400">
            <span className="h-1 w-3 rounded-full bg-gradient-to-r from-blue-500 to-violet-500" />
            {eyebrow}
          </div>
        )}
        <h1 className="text-xl font-semibold tracking-tight text-slate-50 sm:text-2xl">
          {title}
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-slate-400 sm:text-sm">
          {subtitle}
        </p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 backdrop-blur-sm">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
      <span className="leading-relaxed">{message}</span>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03] text-slate-400">
        {icon}
      </div>
      <p className="text-sm font-medium text-slate-200">{title}</p>
      <p className="mt-1 max-w-md text-xs text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="space-y-4 py-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="skeleton-shimmer h-24 rounded-2xl border border-white/[0.05]" />
        <div className="skeleton-shimmer h-24 rounded-2xl border border-white/[0.05]" />
        <div className="skeleton-shimmer h-24 rounded-2xl border border-white/[0.05]" />
      </div>
      <div className="flex items-center justify-center py-6 text-xs text-slate-400">
        <div className="mr-2.5 h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-700 border-t-blue-400" />
        {label}
      </div>
    </div>
  );
}
