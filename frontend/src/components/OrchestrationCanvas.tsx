import React from "react";
import {
  ArrowDown,
  ArrowRight,
  Ban,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  GitCommitHorizontal,
  MinusCircle,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import {
  ORCHESTRATION_NODES,
  type NodeExecutionState,
  type ResolvedNodeInfo,
} from "../utils/orchestration";
import type { WorkflowRun } from "../types/api";

const NODE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  intake: Compass,
  investigation: Search,
  knowledge: BookOpen,
  policy: Scale,
  approval_gate: ShieldAlert,
  execution: Wrench,
  verification: ShieldCheck,
  reporting: FileText,
};

const STATE_CARD_STYLES: Record<NodeExecutionState, string> = {
  completed:
    "border-[#2E6F5E]/45 bg-[#FCFBF7] hover:border-[#2E6F5E]",
  running:
    "border-[#9A6B2F] bg-[#FCFBF7] ring-1 ring-[#9A6B2F]/35",
  waiting:
    "border-[#9A6B2F]/80 bg-[#FBF7EE] ring-1 ring-[#9A6B2F]/30",
  blocked:
    "border-[#9F2B2B]/55 bg-[#FDF7F6] hover:border-[#9F2B2B]",
  failed:
    "border-[#9F2B2B]/65 bg-[#FDF7F6] hover:border-[#9F2B2B]",
  cancelled:
    "border-[#9F2B2B]/35 bg-[#F8F3EF] hover:border-[#9F2B2B]/55",
  skipped:
    "border-dashed border-[#18181B]/20 bg-[#EFEAE0]/50 hover:border-[#18181B]/35",
  pending:
    "border-[#18181B]/12 bg-[#FCFBF7]/85 hover:border-[#9A6B2F]/45",
  idle:
    "border-[#18181B]/14 bg-[#FCFBF7] hover:border-[#9A6B2F]/55",
};

const STATE_PILL_STYLES: Record<NodeExecutionState, string> = {
  completed: "border-[#2E6F5E]/35 bg-[#2E6F5E]/10 text-[#2E6F5E]",
  running: "border-[#9A6B2F]/45 bg-[#9A6B2F]/12 text-[#7D5522]",
  waiting: "border-[#9A6B2F]/50 bg-[#9A6B2F]/15 text-[#7D5522]",
  blocked: "border-[#9F2B2B]/40 bg-[#9F2B2B]/10 text-[#9F2B2B]",
  failed: "border-[#9F2B2B]/45 bg-[#9F2B2B]/10 text-[#9F2B2B]",
  cancelled: "border-[#9F2B2B]/30 bg-[#9F2B2B]/[0.06] text-[#8E2A2A]",
  skipped: "border-[#18181B]/15 bg-[#EFEAE0] text-[#52525B]",
  pending: "border-[#18181B]/15 bg-[#EFEAE0]/70 text-[#52525B]",
  idle: "border-[#9A6B2F]/30 bg-[#EFEAE0]/70 text-[#52525B]",
};

function StateMiniIcon({ state }: { state: NodeExecutionState }) {
  if (state === "completed") return <CheckCircle2 className="h-3 w-3 text-[#2E6F5E]" />;
  if (state === "running") return <span className="h-2 w-2 rounded-full bg-[#9A6B2F] animate-pulse" />;
  if (state === "waiting") return <Clock className="h-3 w-3 text-[#9A6B2F] animate-pulse" />;
  if (state === "failed" || state === "blocked") return <XCircle className="h-3 w-3 text-[#9F2B2B]" />;
  if (state === "cancelled") return <Ban className="h-3 w-3 text-[#9F2B2B]/80" />;
  if (state === "skipped") return <MinusCircle className="h-3 w-3 text-[#52525B]" />;
  return <GitCommitHorizontal className="h-3 w-3 text-[#52525B]" />;
}

/** Physical interlocking metallic/ink chain connector along horizontal spans. */
function HorizontalChainSpan({
  x1,
  x2,
  y,
  stroke,
  animated,
  dashed,
  markerId,
}: {
  x1: number;
  x2: number;
  y: number;
  stroke: string;
  animated: boolean;
  dashed: boolean;
  markerId: string;
}) {
  const mid1 = x1 + (x2 - x1) * 0.34;
  const mid2 = x1 + (x2 - x1) * 0.64;

  return (
    <g>
      <path
        d={`M ${x1} ${y} L ${x2} ${y}`}
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeDasharray={animated ? "5 4" : dashed ? "4 4" : undefined}
        className={animated ? "animate-edge-flow" : ""}
        markerEnd={`url(#${markerId})`}
      />
      {!dashed && (
        <>
          <ellipse
            cx={mid1}
            cy={y}
            rx="6"
            ry="3.1"
            fill="#FCFBF7"
            stroke={stroke}
            strokeWidth="1.35"
          />
          <ellipse
            cx={mid2}
            cy={y}
            rx="6"
            ry="3.1"
            fill="#FCFBF7"
            stroke={stroke}
            strokeWidth="1.35"
          />
          <line
            x1={mid1 + 2}
            y1={y}
            x2={mid2 - 2}
            y2={y}
            stroke={stroke}
            strokeWidth="1.4"
          />
        </>
      )}
    </g>
  );
}

interface OrchestrationCanvasProps {
  workflow: WorkflowRun | null;
  nodesByKey: Record<string, ResolvedNodeInfo>;
  selectedNodeKey: string;
  onSelectNode: (nodeKey: string) => void;
  nodeRunCounts?: Record<string, number>;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

export function OrchestrationCanvas({
  workflow,
  nodesByKey,
  selectedNodeKey,
  onSelectNode,
  nodeRunCounts,
  title = "LangGraph Multi-Agent Orchestration Graph",
  subtitle = "Sequential state transitions with conditional policy routing and persisted HITL interrupt boundaries.",
  compact = false,
}: OrchestrationCanvasProps) {
  const row1 = ORCHESTRATION_NODES.slice(0, 4);
  const row2 = ORCHESTRATION_NODES.slice(4, 8);

  const policyVerdict = workflow?.state_snapshot?.policy_result?.verdict;
  const approvalStatus = workflow?.state_snapshot?.approval_result?.status;
  const isFlowActive =
    workflow?.status === "running" || workflow?.status === "awaiting_approval";

  const edgeColor = (
    fromKey: string,
    toKey: string
  ): { stroke: string; animated: boolean; dashed: boolean; markerId: string } => {
    const fromState = nodesByKey[fromKey]?.state;
    const toState = nodesByKey[toKey]?.state;

    if (fromKey === "policy" && toKey === "execution") {
      const taken = policyVerdict === "auto_approve";
      return {
        stroke: taken ? "#2E6F5E" : "rgba(24,24,27,0.22)",
        animated: Boolean(taken && workflow?.status === "running"),
        dashed: true,
        markerId: taken ? "chain-arrow-sage" : "chain-arrow-ink",
      };
    }
    if (fromKey === "policy" && toKey === "reporting") {
      const taken = policyVerdict === "deny";
      return {
        stroke: taken ? "#9F2B2B" : "rgba(24,24,27,0.18)",
        animated: false,
        dashed: true,
        markerId: taken ? "chain-arrow-crimson" : "chain-arrow-ink",
      };
    }
    if (fromKey === "approval_gate" && toKey === "reporting") {
      const taken =
        approvalStatus === "rejected" ||
        (workflow?.status === "rejected" && policyVerdict !== "deny");
      return {
        stroke: taken ? "#9F2B2B" : "rgba(24,24,27,0.18)",
        animated: false,
        dashed: true,
        markerId: taken ? "chain-arrow-crimson" : "chain-arrow-ink",
      };
    }

    if (fromState === "completed" && toState === "completed") {
      return {
        stroke: "#2E6F5E",
        animated: false,
        dashed: false,
        markerId: "chain-arrow-sage",
      };
    }
    if (fromState === "completed" && (toState === "running" || toState === "waiting")) {
      return {
        stroke: "#9A6B2F",
        animated: isFlowActive,
        dashed: false,
        markerId: "chain-arrow-brass",
      };
    }
    if (
      toState === "failed" ||
      toState === "blocked" ||
      toState === "cancelled" ||
      fromState === "cancelled"
    ) {
      return {
        stroke: "#9F2B2B",
        animated: false,
        dashed: false,
        markerId: "chain-arrow-crimson",
      };
    }
    if (toState === "skipped" || fromState === "skipped") {
      return {
        stroke: "rgba(24,24,27,0.2)",
        animated: false,
        dashed: true,
        markerId: "chain-arrow-ink",
      };
    }
    return {
      stroke: "rgba(24,24,27,0.34)",
      animated: false,
      dashed: false,
      markerId: "chain-arrow-ink",
    };
  };

  const renderNodeCard = (key: string) => {
    const resolved = nodesByKey[key];
    if (!resolved) return null;
    const { spec, state, statusLabel, durationMs } = resolved;
    const Icon = NODE_ICONS[spec.key] || Compass;
    const isSelected = selectedNodeKey === spec.key;
    const count = nodeRunCounts?.[spec.key];

    return (
      <button
        key={spec.key}
        type="button"
        onClick={() => onSelectNode(spec.key)}
        aria-pressed={isSelected}
        data-testid={`agent-node-${spec.key}`}
        className={`group relative z-10 flex w-full flex-col rounded-xl border ${
          compact ? "p-2.5" : "p-3"
        } text-left shadow-paper transition-all duration-150 ${STATE_CARD_STYLES[state]} ${
          isSelected
            ? "ring-2 ring-[#9A6B2F] ring-offset-2 ring-offset-[#F6F3EC]"
            : ""
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52525B] tabular-nums">
            0{spec.stage}
          </span>
          <span
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wide ${STATE_PILL_STYLES[state]}`}
          >
            <StateMiniIcon state={state} />
            {statusLabel}
          </span>
        </div>

        <div className="mt-2 flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#18181B]/12 bg-[#EFEAE0]/80 text-[#18181B]">
            <Icon className="h-3.5 w-3.5 text-[#9A6B2F]" />
          </div>
          <div className="truncate font-serif text-[13px] font-semibold text-[#18181B]">
            {spec.name}
          </div>
        </div>
        <p className="mt-1 truncate text-[11px] text-[#52525B]">{spec.role}</p>

        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#18181B]/10 pt-2 font-mono text-[10px] text-[#52525B] tabular-nums">
          <span className="truncate">{spec.nodeType.replace("Workflow ", "")}</span>
          <span className="shrink-0 font-medium text-[#18181B]">
            {durationMs !== null
              ? durationMs < 1000
                ? `${Math.round(durationMs)}ms`
                : `${(durationMs / 1000).toFixed(1)}s`
              : count !== undefined
                ? `${count} runs`
                : "inspect"}
          </span>
        </div>
      </button>
    );
  };

  const e12 = edgeColor("intake", "investigation");
  const e23 = edgeColor("investigation", "knowledge");
  const e34 = edgeColor("knowledge", "policy");
  const e45 = edgeColor("policy", "approval_gate");
  const e56 = edgeColor("approval_gate", "execution");
  const e67 = edgeColor("execution", "verification");
  const e78 = edgeColor("verification", "reporting");
  const eAuto = edgeColor("policy", "execution");
  const eDeny = edgeColor("policy", "reporting");
  const eReject = edgeColor("approval_gate", "reporting");

  return (
    <div className="paper-surface rounded-xl border border-[#18181B]/14 bg-[#FCFBF7] p-5 shadow-paper">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#18181B]/10 pb-3.5">
        <div>
          <h2 className="font-serif text-base font-semibold text-[#18181B]">{title}</h2>
          <p className="mt-0.5 text-xs text-[#52525B]">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
          <span className="rounded border border-[#2E6F5E]/30 bg-[#2E6F5E]/10 px-2 py-1 text-[#2E6F5E]">
            ENTRY: START → Intake
          </span>
          <span className="rounded border border-[#9A6B2F]/35 bg-[#9A6B2F]/10 px-2 py-1 text-[#7D5522]">
            TERMINAL: Reporting → END
          </span>
        </div>
      </div>

      {/* Desktop Connected 2-Tier Chain Graph Canvas (lg+) */}
      <div className="relative hidden lg:block">
        <svg
          viewBox="0 0 1000 360"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            <marker
              id="chain-arrow-ink"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <polygon points="0 0, 6 3, 0 6" fill="#18181B" fillOpacity="0.65" />
            </marker>
            <marker
              id="chain-arrow-sage"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <polygon points="0 0, 6 3, 0 6" fill="#2E6F5E" />
            </marker>
            <marker
              id="chain-arrow-brass"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <polygon points="0 0, 6 3, 0 6" fill="#9A6B2F" />
            </marker>
            <marker
              id="chain-arrow-crimson"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <polygon points="0 0, 6 3, 0 6" fill="#9F2B2B" />
            </marker>
          </defs>

          {/* Top Row Interlocking Chain Spines (1 -> 2 -> 3 -> 4) */}
          <HorizontalChainSpan x1={225} x2={268} y={76} {...e12} />
          <HorizontalChainSpan x1={475} x2={518} y={76} {...e23} />
          <HorizontalChainSpan x1={725} x2={768} y={76} {...e34} />

          {/* S-Curve Return Chain: 4. Policy -> 5. Approval Gate (require_approval) */}
          <path
            d="M 855 138 C 855 182, 125 148, 125 212"
            fill="none"
            stroke={e45.stroke}
            strokeWidth="1.75"
            strokeDasharray={e45.animated ? "5 4" : undefined}
            className={e45.animated ? "animate-edge-flow" : ""}
            markerEnd={`url(#${e45.markerId})`}
          />
          {/* Interlocking link clasp at midpoint of S-curve */}
          <g transform="translate(490, 162)">
            <rect
              x="-158"
              y="-10"
              width="316"
              height="20"
              rx="4"
              fill="#FCFBF7"
              stroke="rgba(24,24,27,0.16)"
            />
            <text
              x="0"
              y="3.5"
              textAnchor="middle"
              fill="#52525B"
              fontSize="10"
              fontFamily="monospace"
            >
              policy routing: require_approval → approval_gate
            </text>
          </g>

          {/* Conditional Bypass Arc: Policy -> Execution (auto_approve) */}
          <path
            d="M 835 138 C 760 198, 440 165, 375 212"
            fill="none"
            stroke={eAuto.stroke}
            strokeWidth="1.4"
            strokeDasharray="4 4"
            className={eAuto.animated ? "animate-edge-flow" : ""}
          />

          {/* Conditional Bypass Edge: Policy -> Reporting (deny) */}
          <path
            d="M 885 138 L 885 212"
            fill="none"
            stroke={eDeny.stroke}
            strokeWidth="1.4"
            strokeDasharray="4 4"
          />

          {/* Bottom Row Interlocking Chain Spines (5 -> 6 -> 7 -> 8) */}
          <HorizontalChainSpan x1={225} x2={268} y={282} {...e56} />
          <HorizontalChainSpan x1={475} x2={518} y={282} {...e67} />
          <HorizontalChainSpan x1={725} x2={768} y={282} {...e78} />

          {/* Conditional Reject Arc: Approval Gate -> Reporting */}
          <path
            d="M 145 338 C 320 356, 680 356, 865 338"
            fill="none"
            stroke={eReject.stroke}
            strokeWidth="1.4"
            strokeDasharray="4 4"
          />
        </svg>

        <div className="relative space-y-16 py-2">
          <div className="grid grid-cols-4 gap-5">
            {row1.map((spec) => renderNodeCard(spec.key))}
          </div>
          <div className="grid grid-cols-4 gap-5">
            {row2.map((spec) => renderNodeCard(spec.key))}
          </div>
        </div>
      </div>

      {/* Tablet & Mobile Sequential Connected Stack (< lg) */}
      <div className="space-y-2 lg:hidden">
        {ORCHESTRATION_NODES.map((spec, idx) => (
          <React.Fragment key={spec.key}>
            {renderNodeCard(spec.key)}
            {idx < ORCHESTRATION_NODES.length - 1 && (
              <div className="flex items-center justify-center py-0.5 text-[#52525B]">
                <ArrowDown className="h-3.5 w-3.5 text-[#9A6B2F]" />
                {spec.key === "policy" && (
                  <span className="ml-1.5 font-mono text-[9px] text-[#52525B]">
                    conditional routing (require_approval / auto_approve / deny)
                  </span>
                )}
              </div>
            )}
          </React.Fragment>
        ))}
      </div>

      {/* Editorial Legend & Routing Explanation */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#18181B]/10 pt-3.5 text-[11px] text-[#52525B]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#2E6F5E]" />
            Completed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#9A6B2F]" />
            Active / Waiting HITL
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#9F2B2B]" />
            Failed / Blocked / Cancelled
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full border border-[#52525B]" />
            Skipped / Idle
          </span>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#52525B]">
          <ArrowRight className="h-3 w-3 text-[#9A6B2F]" />
          Interlocking chains show sequential state flow; dashed paths show conditional branches.
        </div>
      </div>
    </div>
  );
}
