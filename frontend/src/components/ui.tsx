import React from "react";

const STATUS_STYLES: Record<string, string> = {
  completed: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  approved: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  success: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  healthy: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  active: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  indexed: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  awaiting_approval: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  pending: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  degraded: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  high: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  running: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  triaging: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  submitted: "bg-slate-500/15 text-slate-300 border-slate-500/30",
  cancelled: "bg-slate-500/15 text-slate-400 border-slate-500/30",
  low: "bg-slate-500/15 text-slate-300 border-slate-500/30",
  medium: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  failed: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  rejected: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  critical: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  denied: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  write: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  read: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
};

export function StatusBadge({ value }: { value: string }) {
  const cls =
    STATUS_STYLES[value.toLowerCase()] ||
    "bg-slate-500/15 text-slate-300 border-slate-500/30";
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider ${cls}`}
    >
      {value.replace(/_/g, " ")}
    </span>
  );
}

export function DataOriginBadge({ isDemo }: { isDemo: boolean }) {
  return isDemo ? (
    <span className="inline-flex items-center rounded border border-violet-500/30 bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-violet-300">
      DEMO
    </span>
  ) : (
    <span className="inline-flex items-center rounded border border-cyan-500/30 bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-cyan-300">
      LIVE
    </span>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-slate-800/80 bg-[#0F141E] shadow-sm ${className}`}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">
          {title}
        </h1>
        <p className="mt-0.5 text-sm text-slate-400">{subtitle}</p>
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
      {message}
    </div>
  );
}

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex items-center justify-center py-16 text-sm text-slate-400">
      <div className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-slate-700 border-t-cyan-400" />
      {label}
    </div>
  );
}
