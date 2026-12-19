import React from "react";
import { AlertCircle } from "lucide-react";

const STATUS_STYLES: Record<string, string> = {
  completed: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  approved: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  success: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  healthy: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  active: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  indexed: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  connected: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  openai_live: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  llm_grounded: "border-[#9A6B2F]/40 bg-[#9A6B2F]/10 text-[#7D5522]",
  extractive_grounded: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  deterministic_fallback: "border-[#9A6B2F]/35 bg-[#9A6B2F]/10 text-[#7D5522]",
  awaiting_approval: "border-[#9A6B2F]/45 bg-[#9A6B2F]/12 text-[#7D5522]",
  waiting: "border-[#9A6B2F]/45 bg-[#9A6B2F]/12 text-[#7D5522]",
  pending: "border-[#9A6B2F]/45 bg-[#9A6B2F]/12 text-[#7D5522]",
  degraded: "border-[#9A6B2F]/45 bg-[#9A6B2F]/12 text-[#7D5522]",
  high: "border-[#9A6B2F]/45 bg-[#9A6B2F]/12 text-[#7D5522]",
  running: "border-[#18181B]/30 bg-[#18181B]/[0.07] text-[#18181B]",
  triaging: "border-[#18181B]/30 bg-[#18181B]/[0.07] text-[#18181B]",
  investigating: "border-[#9A6B2F]/40 bg-[#9A6B2F]/10 text-[#7D5522]",
  executing: "border-[#9A6B2F]/45 bg-[#9A6B2F]/12 text-[#7D5522]",
  submitted: "border-[#18181B]/18 bg-[#18181B]/[0.04] text-[#52525B]",
  cancelled: "border-[#9F2B2B]/30 bg-[#9F2B2B]/[0.07] text-[#8E2A2A]",
  skipped: "border-[#18181B]/15 bg-[#EFEAE0]/70 text-[#52525B]",
  idle: "border-[#18181B]/18 bg-[#EFEAE0]/80 text-[#52525B]",
  no_match: "border-[#18181B]/18 bg-[#EFEAE0]/80 text-[#52525B]",
  low: "border-[#18181B]/18 bg-[#EFEAE0]/80 text-[#52525B]",
  medium: "border-[#9A6B2F]/35 bg-[#9A6B2F]/10 text-[#7D5522]",
  failed: "border-[#9F2B2B]/35 bg-[#9F2B2B]/[0.08] text-[#9F2B2B]",
  rejected: "border-[#9F2B2B]/35 bg-[#9F2B2B]/[0.08] text-[#9F2B2B]",
  blocked: "border-[#9F2B2B]/35 bg-[#9F2B2B]/[0.08] text-[#9F2B2B]",
  critical: "border-[#9F2B2B]/40 bg-[#9F2B2B]/10 text-[#9F2B2B]",
  denied: "border-[#9F2B2B]/35 bg-[#9F2B2B]/[0.08] text-[#9F2B2B]",
  down: "border-[#9F2B2B]/35 bg-[#9F2B2B]/[0.08] text-[#9F2B2B]",
  write: "border-[#9A6B2F]/40 bg-[#9A6B2F]/12 text-[#7D5522]",
  read: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  admin: "border-[#18181B]/35 bg-[#18181B] text-[#FCFBF7]",
  approver: "border-[#9A6B2F]/45 bg-[#9A6B2F]/12 text-[#7D5522]",
  operator: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  viewer: "border-[#18181B]/20 bg-[#EFEAE0] text-[#52525B]",
  simulated: "border-[#9A6B2F]/40 bg-[#9A6B2F]/10 text-[#7D5522]",
};

const PULSE_STATES = new Set([
  "running",
  "triaging",
  "investigating",
  "executing",
  "awaiting_approval",
  "waiting",
]);

export function GeometricEmblem({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="1.5"
        y="1.5"
        width="33"
        height="33"
        rx="6"
        fill="#FCFBF7"
        stroke="#18181B"
        strokeOpacity="0.2"
      />
      <circle cx="18" cy="18" r="10.5" stroke="#18181B" strokeWidth="1.2" />
      <circle cx="18" cy="18" r="6" stroke="#9A6B2F" strokeWidth="1" strokeDasharray="2 2" />
      <path d="M18 4.5v27M4.5 18h27" stroke="#9A6B2F" strokeOpacity="0.7" strokeWidth="1" />
      <rect
        x="15.75"
        y="15.75"
        width="4.5"
        height="4.5"
        transform="rotate(45 18 18)"
        fill="#18181B"
      />
    </svg>
  );
}

export function AstrolabeDivider({ label }: { label?: string }) {
  return (
    <div className="my-4 flex items-center gap-3">
      <div className="h-px flex-1 bg-[#18181B]/12" />
      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[#9A6B2F]">
        <span aria-hidden="true">◇</span>
        {label && <span>{label}</span>}
        {label && <span aria-hidden="true">◇</span>}
      </div>
      <div className="h-px flex-1 bg-[#18181B]/12" />
    </div>
  );
}

export function StatusBadge({
  value,
  label,
}: {
  value: string;
  label?: string;
}) {
  const key = value.toLowerCase();
  const cls =
    STATUS_STYLES[key] ||
    "border-[#18181B]/15 bg-[#EFEAE0] text-[#52525B]";
  const showDot = PULSE_STATES.has(key);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider tabular-nums ${cls}`}
    >
      {showDot && (
        <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
      )}
      {label ?? value.replace(/_/g, " ")}
    </span>
  );
}

export function DataOriginBadge({ isDemo }: { isDemo: boolean }) {
  return isDemo ? (
    <span className="inline-flex items-center rounded border border-[#9A6B2F]/35 bg-[#9A6B2F]/10 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#7D5522]">
      DEMO
    </span>
  ) : (
    <span className="inline-flex items-center rounded border border-[#2E6F5E]/35 bg-[#2E6F5E]/10 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#2E6F5E]">
      LIVE
    </span>
  );
}

export function SimulatedBadge({ label = "Simulated Adapter" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#9A6B2F]/35 bg-[#9A6B2F]/10 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#7D5522]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#9A6B2F]" />
      {label}
    </span>
  );
}

export function Card({
  children,
  className = "",
  interactive = false,
  onClick,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      {...rest}
      className={`paper-surface rounded-xl border border-[#18181B]/12 bg-[#FCFBF7] shadow-paper ${
        interactive
          ? "cursor-pointer transition-all duration-150 hover:border-[#9A6B2F]/55 hover:bg-[#FAF7EF]"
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
    blue: "hover:border-[#18181B]/35",
    violet: "hover:border-[#9A6B2F]/50",
    emerald: "hover:border-[#2E6F5E]/45",
    amber: "hover:border-[#9A6B2F]/55",
    rose: "hover:border-[#9F2B2B]/45",
  };
  const iconBox: Record<string, string> = {
    blue: "border-[#18181B]/15 bg-[#EFEAE0] text-[#18181B]",
    violet: "border-[#9A6B2F]/30 bg-[#9A6B2F]/10 text-[#9A6B2F]",
    emerald: "border-[#2E6F5E]/30 bg-[#2E6F5E]/10 text-[#2E6F5E]",
    amber: "border-[#9A6B2F]/35 bg-[#9A6B2F]/12 text-[#7D5522]",
    rose: "border-[#9F2B2B]/30 bg-[#9F2B2B]/[0.08] text-[#9F2B2B]",
  };
  const valueTone: Record<string, string> = {
    blue: "text-[#18181B]",
    violet: "text-[#7D5522]",
    emerald: "text-[#2E6F5E]",
    amber: "text-[#9A6B2F]",
    rose: "text-[#9F2B2B]",
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group paper-surface w-full rounded-xl border border-[#18181B]/12 bg-[#FCFBF7] p-4 text-left shadow-paper transition-all duration-150 ${accentRing[accent]}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#52525B]">{label}</span>
        <div
          className={`flex h-8 w-8 items-center justify-center rounded-lg border ${iconBox[accent]}`}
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
        <div className="mt-1 truncate text-[11px] text-[#52525B]/85 group-hover:text-[#18181B]">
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
    <div className="mb-6 flex flex-col gap-3 border-b border-[#18181B]/10 pb-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && (
          <div className="mb-1.5 flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9A6B2F]">
            <span className="h-px w-5 bg-[#9A6B2F]" />
            {eyebrow}
          </div>
        )}
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-[#18181B] sm:text-[28px] sm:leading-tight">
          {title}
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-[#52525B] sm:text-sm">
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
    <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-[#9F2B2B]/35 bg-[#9F2B2B]/[0.06] px-4 py-3 text-xs text-[#7F1D1D]">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#9F2B2B]" />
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
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[#18181B]/12 bg-[#EFEAE0]/70 text-[#52525B]">
        {icon}
      </div>
      <p className="font-serif text-base font-medium text-[#18181B]">{title}</p>
      <p className="mt-1 max-w-md text-xs text-[#52525B]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="space-y-4 py-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="skeleton-shimmer h-24 rounded-xl border border-[#18181B]/10" />
        <div className="skeleton-shimmer h-24 rounded-xl border border-[#18181B]/10" />
        <div className="skeleton-shimmer h-24 rounded-xl border border-[#18181B]/10" />
      </div>
      <div className="flex items-center justify-center py-6 text-xs text-[#52525B]">
        <div className="mr-2.5 h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#18181B]/20 border-t-[#9A6B2F]" />
        {label}
      </div>
    </div>
  );
}
