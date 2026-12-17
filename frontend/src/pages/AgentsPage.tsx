import { useEffect, useState } from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  GitBranch,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import {
  Card,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { api, ApiError } from "../services/apiClient";
import type { AgentStatus, WorkflowRun } from "../types/api";

interface GraphNodeCard {
  key: string;
  name: string;
  role: string;
  nodeType: string;
  description: string;
  node_name: string;
  total_executions: number;
  status: string;
  lastSummary: string | null;
}

const ALL_EIGHT_GRAPH_NODES: Array<{
  key: string;
  name: string;
  role: string;
  nodeType: string;
  description: string;
  node_name: string;
}> = [
  {
    key: "intake",
    name: "Intake Agent",
    role: "Classification & Normalization",
    nodeType: "Workflow AI Node",
    description:
      "Classifies operational intent, priority, and target service using structured LLM rules or deterministic fallback.",
    node_name: "intake",
  },
  {
    key: "investigation",
    name: "Investigation Agent",
    role: "Telemetry & Log Diagnostics",
    nodeType: "Workflow Read-Tool Node",
    description:
      "Runs read-only service health, log search, and environment status checks across target infrastructure.",
    node_name: "investigation",
  },
  {
    key: "knowledge",
    name: "Knowledge Agent",
    role: "RAG Retrieval & Grounding",
    nodeType: "Workflow RAG Node",
    description:
      "Queries Enterprise Knowledge Center pgvector index for relevant runbooks and cites matching passages.",
    node_name: "knowledge",
  },
  {
    key: "policy",
    name: "Policy Agent",
    role: "Risk & Compliance Evaluation",
    nodeType: "Workflow Governance Node",
    description:
      "Evaluates denylists, operational risk score, and determines auto_approve, require_approval, or deny routing.",
    node_name: "policy",
  },
  {
    key: "approval_gate",
    name: "Approval Gate",
    role: "Human-in-the-Loop Interrupt",
    nodeType: "LangGraph Interrupt Gate",
    description:
      "Pauses stateful LangGraph checkpoints and persists pending approval requests until Approver/Admin decision.",
    node_name: "approval_gate",
  },
  {
    key: "execution",
    name: "Execution Agent",
    role: "Authorized Write Invocation",
    nodeType: "Workflow Tool Node",
    description:
      "Executes allowlisted state-changing tools with idempotency keys strictly after policy or human approval.",
    node_name: "execution",
  },
  {
    key: "verification",
    name: "Verification Node",
    role: "Post-Action Telemetry Check",
    nodeType: "Workflow Verification Node",
    description:
      "Validates executed action results and performs a follow-up service_health_check before reporting.",
    node_name: "verification",
  },
  {
    key: "reporting",
    name: "Reporting Agent",
    role: "Operational Report Synthesis",
    nodeType: "Workflow Synthesis Node",
    description:
      "Compiles findings, policy outcomes, citations, and recommendations into a persistent final operational report.",
    node_name: "reporting",
  },
];

export function AgentsPage() {
  const [nodes, setNodes] = useState<GraphNodeCard[]>([]);
  const [workflowCount, setWorkflowCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const [agentRes, wfRes] = await Promise.all([
          api.listAgents(controller.signal),
          Promise.resolve(api.listWorkflows(undefined, controller.signal))
            .then((res) => res ?? { items: [] as WorkflowRun[], total: 0, skip: 0, limit: 50 })
            .catch(() => ({ items: [] as WorkflowRun[], total: 0, skip: 0, limit: 50 })),
        ]);
        if (controller.signal.aborted) return;

        const byNode = new Map<string, AgentStatus>();
        for (const a of agentRes) {
          byNode.set(a.node_name, a);
        }

        const traceCounts = new Map<string, number>();
        const lastSummaries = new Map<string, string>();
        for (const wf of wfRes.items || []) {
          const trace = wf.state_snapshot?.node_trace;
          if (Array.isArray(trace)) {
            for (const step of trace) {
              if (step?.node) {
                traceCounts.set(step.node, (traceCounts.get(step.node) || 0) + 1);
                if (!lastSummaries.has(step.node) && step.summary) {
                  lastSummaries.set(step.node, step.summary);
                }
              }
            }
          }
        }

        const merged: GraphNodeCard[] = ALL_EIGHT_GRAPH_NODES.map((spec) => {
          const apiItem = byNode.get(spec.node_name);
          return {
            ...spec,
            name: apiItem?.name || spec.name,
            total_executions:
              apiItem?.total_executions ?? traceCounts.get(spec.node_name) ?? 0,
            status: apiItem?.status || "active",
            lastSummary: lastSummaries.get(spec.node_name) || null,
          };
        });

        setNodes(merged);
        setWorkflowCount(wfRes.total || wfRes.items.length);
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
          return;
        }
        setError(err instanceof ApiError ? err.message : "Failed to load agents.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, []);

  const totalExecutions = nodes.reduce((acc, n) => acc + n.total_executions, 0);

  return (
    <div>
      <PageHeader
        eyebrow="LangGraph Architecture · 8 Pipeline Nodes"
        title="Specialized AI Agents"
        subtitle="Inspect the eight deterministic and LLM-backed LangGraph workflow nodes governing intake, investigation, RAG knowledge, policy, HITL approval, execution, verification, and reporting."
      />

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState label="Loading workflow node telemetry..." />
      ) : (
        <div className="space-y-6">
          {/* Architecture Summary Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs text-slate-400">Configured Graph Nodes</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-blue-300">
                  {nodes.length}
                </p>
              </div>
              <GitBranch className="h-5 w-5 text-blue-400" />
            </Card>
            <Card className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs text-slate-400">Total Audited Node Runs</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-violet-300">
                  {totalExecutions}
                </p>
              </div>
              <Activity className="h-5 w-5 text-violet-400" />
            </Card>
            <Card className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs text-slate-400">Workflow Participation</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-emerald-300">
                  {workflowCount} runs
                </p>
              </div>
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
            {nodes.map((node, index) => {
              const Icon =
                node.key === "approval_gate"
                  ? ShieldAlert
                  : node.key === "execution"
                    ? Wrench
                    : node.key === "verification"
                      ? CheckCircle2
                      : Bot;
              return (
                <Card key={node.key} interactive className="flex flex-col p-5">
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-500/30 bg-gradient-to-br from-blue-500/15 to-violet-500/15 text-blue-300">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-100">
                          {node.name}
                        </h3>
                        <p className="text-[11px] text-slate-400">{node.role}</p>
                      </div>
                    </div>
                    <StatusBadge value={node.status} />
                  </div>

                  <span className="mb-2.5 inline-flex w-fit rounded-md border border-violet-500/25 bg-violet-500/10 px-2 py-0.5 font-mono text-[10px] text-violet-300">
                    Stage {index + 1} · {node.nodeType}
                  </span>

                  <p className="mb-4 flex-1 text-xs leading-relaxed text-slate-300">
                    {node.description}
                  </p>

                  {node.lastSummary && (
                    <div className="mb-3 rounded-lg border border-white/[0.06] bg-[#060911]/80 p-2 text-[11px] text-slate-400">
                      <span className="font-mono text-[10px] uppercase text-slate-500">
                        Latest Activity:{" "}
                      </span>
                      <span className="line-clamp-2 text-slate-300">
                        {node.lastSummary}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs">
                    <span className="font-mono text-[11px] text-slate-500">
                      node: {node.node_name}
                    </span>
                    <span className="font-mono font-medium text-blue-300">
                      {node.total_executions} executions
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
