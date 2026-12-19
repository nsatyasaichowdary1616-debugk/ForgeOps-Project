import type { ApprovalRequest, WorkflowRun } from "../types/api";

export type NodeExecutionState =
  | "completed"
  | "running"
  | "waiting"
  | "blocked"
  | "failed"
  | "cancelled"
  | "skipped"
  | "pending"
  | "idle";

export interface OrchestrationNodeSpec {
  stage: number;
  key: string;
  node_name: string;
  name: string;
  shortLabel: string;
  role: string;
  nodeType: string;
  purpose: string;
  responsibilities: string[];
  contract: string;
  tokenBudget: string;
  sampleLatencyMs: number;
  sampleLog: string;
  edgesOut: Array<{ target: string; condition?: string }>;
}

export interface TraceStepItem {
  step: number;
  node: string;
  agent: string;
  status: string;
  summary: string;
  timestamp?: string;
}

export interface ResolvedNodeInfo {
  spec: OrchestrationNodeSpec;
  state: NodeExecutionState;
  statusLabel: string;
  reason: string;
  traceStep: TraceStepItem | null;
  durationMs: number | null;
  inputData: Record<string, any> | null;
  outputData: Record<string, any> | null;
  errorInfo: string | null;
}

export const ORCHESTRATION_NODES: OrchestrationNodeSpec[] = [
  {
    stage: 1,
    key: "intake",
    node_name: "intake",
    name: "Intake Agent",
    shortLabel: "Intake",
    role: "Classification & Normalization",
    nodeType: "Workflow AI Node",
    purpose:
      "Normalizes incoming operational requests, extracts impacted enterprise services, and classifies intent and severity.",
    responsibilities: [
      "Parse request title, description, category, and priority",
      "Identify impacted service slug (e.g. payments-api, postgres-orders)",
      "Invoke structured LLM classifier or deterministic rules fallback",
    ],
    contract: "Schema: IntakeClassification{category, priority, target_service, intent_summary}",
    tokenBudget: "1,200 tokens max",
    sampleLatencyMs: 142,
    sampleLog: "intake -> classified payments-api (priority=high, category=incident, intent=upstream_502)",
    edgesOut: [{ target: "investigation" }],
  },
  {
    stage: 2,
    key: "investigation",
    node_name: "investigation",
    name: "Investigation Agent",
    shortLabel: "Investigation",
    role: "Telemetry & Log Diagnostics",
    nodeType: "Workflow Read-Tool Node",
    purpose:
      "Collects read-only service health, latency/error telemetry, and application log diagnostics across allowlisted adapters.",
    responsibilities: [
      "Run service_health_check on target service",
      "Search recent ERROR/WARN logs via application_log_search",
      "Capture platform environment status via operational_status_check",
    ],
    contract: "Tools[RO]: service_health_check, application_log_search, operational_status_check",
    tokenBudget: "0 LLM tokens (read tools)",
    sampleLatencyMs: 96,
    sampleLog: "service_health_check(payments-api) -> degraded (p95=842ms, 502_spike=true)",
    edgesOut: [{ target: "knowledge" }],
  },
  {
    stage: 3,
    key: "knowledge",
    node_name: "knowledge",
    name: "Knowledge Agent",
    shortLabel: "Knowledge",
    role: "RAG Retrieval & Grounding",
    nodeType: "Workflow RAG Node",
    purpose:
      "Retrieves grounded SOPs, incident runbooks, and compliance policy passages from Enterprise Knowledge Center vectors.",
    responsibilities: [
      "Generate query embedding vector via OpenAI or deterministic fallback",
      "Query PostgreSQL pgvector (or SQLite cosine similarity) top-k chunks",
      "Attach similarity-scored source citations to shared workflow state",
    ],
    contract: "RAG[pgvector]: top_k=4 cosine similarity + sentence-window citation grounding",
    tokenBudget: "2,400 tokens context",
    sampleLatencyMs: 118,
    sampleLog: "knowledge -> matched 3 passages (top citation: payments-api-runbook.txt, score=0.91)",
    edgesOut: [{ target: "policy" }],
  },
  {
    stage: 4,
    key: "policy",
    node_name: "policy",
    name: "Policy Agent",
    shortLabel: "Policy",
    role: "Risk & Compliance Governance",
    nodeType: "Workflow Governance Node",
    purpose:
      "Evaluates hard denylists, operational risk scores, and server-side HITL guardrails to route downstream execution safely.",
    responsibilities: [
      "Enforce security denylists before consulting any LLM",
      "Compute risk score and propose allowlisted write actions",
      "Route cleanly to Approval Gate (require_approval), Execution (auto_approve), or Reporting (deny)",
    ],
    contract: "Guardrail: deterministic denylist + RiskScore[0..1] -> verdict(require_approval | auto_approve | deny)",
    tokenBudget: "800 tokens policy eval",
    sampleLatencyMs: 64,
    sampleLog: "policy -> verdict=require_approval (risk=0.85; state-changing tools gated)",
    edgesOut: [
      { target: "approval_gate", condition: "require_approval" },
      { target: "execution", condition: "auto_approve" },
      { target: "reporting", condition: "deny" },
    ],
  },
  {
    stage: 5,
    key: "approval_gate",
    node_name: "approval_gate",
    name: "Approval Gate",
    shortLabel: "Approval Gate",
    role: "Human-in-the-Loop Interrupt",
    nodeType: "LangGraph Interrupt Gate",
    purpose:
      "Pauses stateful LangGraph checkpoints via interrupt() until an authorized Approver or Admin signs off in Human Approval Center.",
    responsibilities: [
      "Persist ApprovalRequest with investigation evidence and proposed write tools",
      "Halt state graph execution at SQLAlchemyCheckpointSaver boundary",
      "Resume via Command(resume=...) toward Execution (approved) or Reporting (rejected)",
    ],
    contract: "Interrupt: SQLAlchemyCheckpointSaver pause -> RBAC(approver|admin) resume boundary",
    tokenBudget: "0 tokens (HITL pause)",
    sampleLatencyMs: 0,
    sampleLog: "approval_gate -> checkpoint paused awaiting human authorization (status=waiting)",
    edgesOut: [
      { target: "execution", condition: "approved" },
      { target: "reporting", condition: "rejected" },
    ],
  },
  {
    stage: 6,
    key: "execution",
    node_name: "execution",
    name: "Execution Agent",
    shortLabel: "Execution",
    role: "Authorized Write Invocation",
    nodeType: "Workflow Tool Node",
    purpose:
      "Executes policy-approved write actions with idempotency keys after verifying backend authorization and approval records.",
    responsibilities: [
      "Enforce defense-in-depth Policy + Approval verification before write execution",
      "Execute incident_ticket_create and notification_dispatch with retry policy",
      "Record durable per-workflow Idempotency-Key execution telemetry",
    ],
    contract: "Tools[RW]: incident_ticket_create, notification_dispatch (requires approved_by_id + verdict)",
    tokenBudget: "0 tokens (tool execution)",
    sampleLatencyMs: 215,
    sampleLog: "execution -> created incident INC-4092 via Idempotency-Key check (simulated adapter)",
    edgesOut: [{ target: "verification" }],
  },
  {
    stage: 7,
    key: "verification",
    node_name: "verification",
    name: "Verification Agent",
    shortLabel: "Verification",
    role: "Post-Action Telemetry Check",
    nodeType: "Workflow Verification Node",
    purpose:
      "Validates executed tool outcomes and runs a follow-up service_health_check prior to final operational synthesis.",
    responsibilities: [
      "Confirm all executed tool actions completed cleanly without failures",
      "Perform post-execution service_health_check telemetry probe",
      "Surface verification verdict and residual risk to Reporting Agent",
    ],
    contract: "Probe: post-execution service_health_check + tool receipt verification",
    tokenBudget: "600 tokens check",
    sampleLatencyMs: 88,
    sampleLog: "verification -> verified=true; ticket receipt confirmed, telemetry stable",
    edgesOut: [{ target: "reporting" }],
  },
  {
    stage: 8,
    key: "reporting",
    node_name: "reporting",
    name: "Reporting Agent",
    shortLabel: "Reporting",
    role: "Operational Report Synthesis",
    nodeType: "Workflow Synthesis Node",
    purpose:
      "Compiles root-cause diagnostics, grounded citations, policy/approval decisions, and recommendations into a persistent final report.",
    responsibilities: [
      "Synthesize intake, investigation, policy, approval, and verification outputs",
      "Preserve grounded knowledge citations and verification badge",
      "Persist executive operational report to PostgreSQL/SQLite WorkflowRun",
    ],
    contract: "Output: FinalReport{root_cause, citations, approval_audit, verification_verdict}",
    tokenBudget: "1,800 tokens synthesis",
    sampleLatencyMs: 175,
    sampleLog: "reporting -> compiled grounded report & sealed workflow state (status=completed)",
    edgesOut: [],
  },
];

const NODE_INDEX = new Map<string, number>(
  ORCHESTRATION_NODES.map((n, idx) => [n.key, idx])
);

export function formatDurationMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) {
    return "Not recorded";
  }
  if (ms < 1000) {
    return `${Math.round(ms)} ms`;
  }
  if (ms < 60_000) {
    return `${(ms / 1000).toFixed(2)} s`;
  }
  const mins = Math.floor(ms / 60_000);
  const secs = Math.round((ms % 60_000) / 1000);
  return `${mins}m ${secs}s`;
}

export function parseUtcMs(ts: string | null | undefined): number {
  if (!ts) return NaN;
  const trimmed = ts.trim();
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const normalized = hasTz ? trimmed : `${trimmed}Z`;
  return new Date(normalized).getTime();
}

export function getWorkflowDurationMs(wf: WorkflowRun | null): number | null {
  if (!wf?.started_at || !wf?.completed_at) return null;
  const start = parseUtcMs(wf.started_at);
  const end = parseUtcMs(wf.completed_at);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return end - start;
}

function computeTraceDurations(
  wf: WorkflowRun,
  trace: TraceStepItem[]
): Map<string, number | null> {
  const map = new Map<string, number | null>();
  const startMs = wf.started_at ? parseUtcMs(wf.started_at) : NaN;

  trace.forEach((step, idx) => {
    if (!step.timestamp) {
      map.set(step.node, null);
      return;
    }
    const currMs = parseUtcMs(step.timestamp);
    if (!Number.isFinite(currMs)) {
      map.set(step.node, null);
      return;
    }
    let prevMs = NaN;
    if (idx === 0) {
      prevMs = startMs;
    } else if (trace[idx - 1]?.timestamp) {
      prevMs = parseUtcMs(trace[idx - 1].timestamp!);
    }
    if (Number.isFinite(prevMs) && currMs >= prevMs && currMs - prevMs < 86_400_000) {
      map.set(step.node, currMs - prevMs);
    } else {
      map.set(step.node, null);
    }
  });
  return map;
}

function buildNodeIO(
  wf: WorkflowRun,
  nodeKey: string,
  approval?: ApprovalRequest | null
): { inputData: Record<string, any> | null; outputData: Record<string, any> | null } {
  const snap = wf.state_snapshot || {};
  switch (nodeKey) {
    case "intake":
      return {
        inputData: {
          request_id: wf.request_id,
          thread_id: wf.thread_id,
          target_service: snap.intake_result?.target_service || undefined,
        },
        outputData: snap.intake_result || null,
      };
    case "investigation":
      return {
        inputData: {
          target_service: snap.intake_result?.target_service || snap.investigation_result?.target_service || "target-service",
          read_tools: [
            "service_health_check",
            "application_log_search",
            "operational_status_check",
          ],
        },
        outputData: snap.investigation_result || null,
      };
    case "knowledge":
      return {
        inputData: {
          target_service: snap.intake_result?.target_service || snap.investigation_result?.target_service || null,
          intent: snap.intake_result?.intent || null,
        },
        outputData: snap.knowledge_result || null,
      };
    case "policy":
      return {
        inputData: {
          intake_priority: snap.intake_result?.classified_priority || null,
          service_status: snap.investigation_result?.service_health?.status || null,
          citations_found: Array.isArray(snap.knowledge_result?.citations)
            ? snap.knowledge_result.citations.length
            : 0,
        },
        outputData: snap.policy_result || null,
      };
    case "approval_gate":
      return {
        inputData: snap.policy_result
          ? {
              policy_verdict: snap.policy_result.verdict,
              risk_score: snap.policy_result.risk_score,
              reason: snap.policy_result.reason,
              proposed_actions: snap.policy_result.proposed_actions || [],
            }
          : approval
            ? {
                proposed_action: approval.proposed_action,
                risk_score: approval.risk_score,
                reason: approval.reason,
              }
            : null,
        outputData:
          snap.approval_result ||
          (approval
            ? {
                approval_id: approval.id,
                status: approval.status,
                decided_by_email: approval.decided_by_email,
                comment: approval.decision_comment,
              }
            : null),
      };
    case "execution":
      return {
        inputData: snap.policy_result?.proposed_actions
          ? {
              authorized_by: snap.approval_result?.decided_by_email || snap.policy_result?.verdict,
              proposed_actions: snap.policy_result.proposed_actions,
            }
          : null,
        outputData: snap.execution_result || null,
      };
    case "verification":
      return {
        inputData: snap.execution_result
          ? {
              executed_count: Array.isArray(snap.execution_result.actions_executed)
                ? snap.execution_result.actions_executed.length
                : 0,
              target_service: snap.investigation_result?.target_service || null,
            }
          : null,
        outputData: snap.verification_result || null,
      };
    case "reporting":
      return {
        inputData: {
          workflow_status: wf.status,
          policy_verdict: snap.policy_result?.verdict || null,
          approval_status: snap.approval_result?.status || null,
          verified: snap.verification_result?.verified ?? null,
        },
        outputData: wf.final_report || null,
      };
    default:
      return { inputData: null, outputData: null };
  }
}

export function resolveOrchestrationNodes(
  wf: WorkflowRun | null,
  approval?: ApprovalRequest | null
): Record<string, ResolvedNodeInfo> {
  const result: Record<string, ResolvedNodeInfo> = {};

  if (!wf) {
    for (const spec of ORCHESTRATION_NODES) {
      result[spec.key] = {
        spec,
        state: "idle",
        statusLabel: "Idle",
        reason: "Select a workflow run or trigger Run AI to inspect execution flow.",
        traceStep: null,
        durationMs: null,
        inputData: null,
        outputData: null,
        errorInfo: null,
      };
    }
    return result;
  }

  const snap = wf.state_snapshot || {};
  const rawTrace: TraceStepItem[] = Array.isArray(snap.node_trace) ? snap.node_trace : [];
  const traceByNode = new Map<string, TraceStepItem>();
  let lastTracedIdx = -1;
  for (const step of rawTrace) {
    if (step?.node) {
      traceByNode.set(step.node, step);
      const idx = NODE_INDEX.get(step.node);
      if (idx !== undefined && idx > lastTracedIdx) {
        lastTracedIdx = idx;
      }
    }
  }
  const durations = computeTraceDurations(wf, rawTrace);

  const policyVerdict: string | undefined = snap.policy_result?.verdict;
  const approvalStatus: string | undefined =
    snap.approval_result?.status || approval?.status;
  const currentIdx = NODE_INDEX.get(wf.current_node) ?? -1;

  // Determine pivot indices accurately for terminal/interrupted states
  const failedTracedStep = rawTrace.find((t) => t.status === "failed");
  const failedIdx = failedTracedStep
    ? (NODE_INDEX.get(failedTracedStep.node) ?? currentIdx)
    : wf.status === "failed"
      ? rawTrace.length > 0
        ? Math.min(ORCHESTRATION_NODES.length - 1, lastTracedIdx + 1)
        : Math.max(0, currentIdx)
      : -1;

  const cancelPivotIdx =
    wf.status === "cancelled"
      ? currentIdx >= 0
        ? currentIdx
        : Math.min(ORCHESTRATION_NODES.length - 1, Math.max(0, lastTracedIdx + 1))
      : -1;

  for (let idx = 0; idx < ORCHESTRATION_NODES.length; idx++) {
    const spec = ORCHESTRATION_NODES[idx];
    const traced = traceByNode.get(spec.key) || null;
    const durationMs = durations.get(spec.key) ?? null;
    const { inputData, outputData } = buildNodeIO(wf, spec.key, approval);

    let state: NodeExecutionState = "pending";
    let statusLabel = "Pending";
    let reason = "Queued for downstream LangGraph execution.";
    let errorInfo: string | null = null;

    if (wf.status === "completed") {
      if (spec.key === "approval_gate" && policyVerdict === "auto_approve") {
        state = "skipped";
        statusLabel = "Bypassed";
        reason = "Skipped cleanly via Policy auto_approve path (read-only low risk).";
      } else if (
        (spec.key === "execution" || spec.key === "verification") &&
        (policyVerdict === "deny" || approvalStatus === "rejected")
      ) {
        state = "skipped";
        statusLabel = "Skipped";
        reason = "Write execution skipped cleanly per governance decision.";
      } else if (traced) {
        state = traced.status === "failed" ? "failed" : "completed";
        statusLabel = state === "failed" ? "Failed" : "Completed";
        reason = traced.summary;
      } else {
        // Fallback for seeded demo completed runs without full node_trace array
        state = "completed";
        statusLabel = "Completed";
        reason = "Stage completed cleanly in workflow execution.";
      }
    } else if (wf.status === "awaiting_approval") {
      if (idx < 4 && (traced || rawTrace.length === 0)) {
        state = "completed";
        statusLabel = "Completed";
        reason = traced?.summary || "Completed prior to Human Approval Gate.";
      } else if (spec.key === "approval_gate") {
        state = "waiting";
        statusLabel = "Awaiting Approval";
        reason =
          snap.policy_result?.reason ||
          "LangGraph checkpoint interrupted; waiting for Approver/Admin decision.";
      } else {
        state = "pending";
        statusLabel = "Waiting on Gate";
        reason = "Halted downstream pending Approval Gate authorization.";
      }
    } else if (wf.status === "running") {
      if (traced) {
        state = "completed";
        statusLabel = "Completed";
        reason = traced.summary;
      } else {
        const activeIdx = currentIdx >= 0 ? currentIdx : lastTracedIdx + 1;
        if (idx === activeIdx) {
          state = "running";
          statusLabel = "Running";
          reason = "Currently executing inside LangGraph worker.";
        } else if (idx < activeIdx) {
          state = "completed";
          statusLabel = "Completed";
          reason = "Stage completed.";
        } else {
          state = "pending";
          statusLabel = "Pending";
          reason = "Queued for sequential execution.";
        }
      }
    } else if (wf.status === "cancelled") {
      if (idx < cancelPivotIdx && (traced || rawTrace.length === 0)) {
        state = "completed";
        statusLabel = "Completed";
        reason = traced?.summary || "Completed prior to workflow cancellation.";
      } else if (idx === cancelPivotIdx) {
        state = "cancelled";
        statusLabel = "Cancelled";
        reason =
          approval?.decision_comment ||
          "Workflow cancelled while interrupted at this stage.";
      } else {
        state = "cancelled";
        statusLabel = "Cancelled";
        reason = "Downstream stage terminated cleanly on cancellation (not pending).";
      }
    } else if (wf.status === "rejected") {
      if (policyVerdict === "deny") {
        if (idx < 3 && (traced || rawTrace.length === 0)) {
          state = "completed";
          statusLabel = "Completed";
          reason = traced?.summary || "Completed upstream stage.";
        } else if (spec.key === "policy") {
          state = "blocked";
          statusLabel = "Denied";
          reason = snap.policy_result?.reason || "Denied by Policy Agent safeguard.";
          errorInfo = reason;
        } else if (spec.key === "reporting" && (traced || wf.final_report)) {
          state = "completed";
          statusLabel = "Completed";
          reason = traced?.summary || wf.final_report?.executive_summary || "Final denial report synthesized.";
        } else {
          state = "skipped";
          statusLabel = "Skipped";
          reason = "Halted by Policy Agent deny verdict; write actions never ran.";
        }
      } else {
        // Human Approval Gate rejection
        if (idx < 4 && (traced || rawTrace.length === 0)) {
          state = "completed";
          statusLabel = "Completed";
          reason = traced?.summary || "Completed prior to Approval Gate.";
        } else if (spec.key === "approval_gate") {
          state = "blocked";
          statusLabel = "Rejected";
          reason =
            snap.approval_result?.comment ||
            approval?.decision_comment ||
            "Action rejected by Approver/Admin at Human Approval Gate.";
          errorInfo = reason;
        } else if (spec.key === "reporting" && (traced || wf.final_report)) {
          state = "completed";
          statusLabel = "Completed";
          reason = traced?.summary || wf.final_report?.executive_summary || "Rejection summary report recorded.";
        } else {
          state = "skipped";
          statusLabel = "Skipped";
          reason = "Never executed — halted by Approval Gate rejection.";
        }
      }
    } else if (wf.status === "failed") {
      if (traced && traced.status !== "failed" && idx < failedIdx) {
        state = "completed";
        statusLabel = "Completed";
        reason = traced.summary;
      } else if (idx === failedIdx) {
        state = "failed";
        statusLabel = "Failed";
        errorInfo = wf.error_message || traced?.summary || "Workflow stage failed.";
        reason = errorInfo;
      } else if (idx < failedIdx && rawTrace.length === 0) {
        state = "completed";
        statusLabel = "Completed";
        reason = "Completed prior to failure.";
      } else {
        state = "skipped";
        statusLabel = "Halted";
        reason = "Aborted downstream after upstream stage failure (not pending).";
      }
    }

    result[spec.key] = {
      spec,
      state,
      statusLabel,
      reason,
      traceStep: traced,
      durationMs,
      inputData,
      outputData,
      errorInfo,
    };
  }

  return result;
}
