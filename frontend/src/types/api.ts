export type UserRole = "admin" | "approver" | "operator" | "viewer";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in_minutes: number;
  user: User;
}

export type RequestCategory =
  | "incident"
  | "access"
  | "deployment"
  | "infrastructure"
  | "security"
  | "compliance"
  | "other";

export type RequestPriority = "low" | "medium" | "high" | "critical";

export type RequestStatus =
  | "submitted"
  | "triaging"
  | "investigating"
  | "awaiting_approval"
  | "executing"
  | "completed"
  | "rejected"
  | "failed"
  | "cancelled";

export interface WorkflowHistoryEntry {
  status: string;
  actor: string;
  note: string;
  timestamp: string;
}

export interface OperationalRequest {
  id: string;
  request_code: string;
  title: string;
  description: string;
  category: RequestCategory;
  priority: RequestPriority;
  status: RequestStatus;
  target_service: string | null;
  ai_summary: string | null;
  workflow_history: WorkflowHistoryEntry[];
  is_demo: boolean;
  submitted_by: string;
  created_at: string;
  updated_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  skip: number;
  limit: number;
}

export interface WorkflowRun {
  id: string;
  request_id: string;
  thread_id: string;
  current_node: string;
  status: string;
  state_snapshot: Record<string, any>;
  final_report: Record<string, any> | null;
  step_count: number;
  retry_count: number;
  error_message: string | null;
  is_demo: boolean;
  started_by: string | null;
  started_at: string;
  completed_at: string | null;
}

export interface ApprovalRequest {
  id: string;
  workflow_run_id: string;
  request_id: string;
  proposed_action: string;
  proposed_tools: Array<Record<string, any>>;
  reason: string;
  evidence: Record<string, any>;
  policy_verdict: string;
  risk_score: number;
  status: "pending" | "approved" | "rejected";
  decided_by: string | null;
  decided_by_email: string | null;
  decision_comment: string | null;
  decided_at: string | null;
  is_demo: boolean;
  created_at: string;
}

export interface AgentStatus {
  key: string;
  name: string;
  role: string;
  description: string;
  node_name: string;
  total_executions: number;
  status: string;
}

export interface KnowledgeDocument {
  id: string;
  filename: string;
  content_type: string;
  category: string;
  byte_size: number;
  sha256_hash: string;
  chunk_count: number;
  embedding_provider: string;
  status: string;
  uploaded_by: string | null;
  created_at: string;
}

export interface DocumentCitation {
  document_id: string;
  filename: string;
  category: string;
  chunk_id: string;
  chunk_index: number;
  page: number | null;
  score: number;
  passage: string;
}

export interface KnowledgeQueryResponse {
  query: string;
  answer: string;
  answer_mode: "llm_grounded" | "extractive_grounded" | "no_match";
  embedding_provider: string;
  citations: DocumentCitation[];
}

export interface ToolCatalogItem {
  name: string;
  description: string;
  risk_level: "read" | "write";
  requires_approval_in_workflow: boolean;
  input_schema: Record<string, any>;
}

export interface ToolExecution {
  id: string;
  workflow_run_id: string | null;
  request_id: string | null;
  tool_name: string;
  risk_level: string;
  arguments: Record<string, any>;
  result: Record<string, any> | null;
  status: string;
  error_message: string | null;
  duration_ms: number;
  retry_attempt: number;
  idempotency_key: string | null;
  executed_by: string | null;
  executed_at: string;
}

export interface IncidentTicket {
  id: string;
  ticket_number: string;
  title: string;
  description: string;
  service_name: string;
  severity: string;
  status: string;
  assignee: string | null;
  resolution_note: string | null;
  linked_request_id: string | null;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_type: string;
  event_type: string;
  resource_type: string;
  resource_id: string | null;
  status: string;
  details: Record<string, any>;
  correlation_id: string | null;
  created_at: string;
}

export interface DashboardSummary {
  data_scope: "all" | "live" | "demo";
  kpis: {
    total_workflows: number;
    active_workflows: number;
    completed_workflows: number;
    failed_workflows: number;
    rejected_workflows: number;
    pending_approvals: number;
    total_requests: number;
    live_workflow_count: number;
    demo_workflow_count: number;
  };
  agent_activity: AgentStatus[];
  workflow_timeline: Array<{
    label: string;
    completed: number;
    awaiting_approval: number;
    failed: number;
    rejected: number;
  }>;
  pending_approval_items: ApprovalRequest[];
  recent_incidents: IncidentTicket[];
  execution_metrics: {
    total_tool_executions: number;
    successful_executions: number;
    failed_executions: number;
    success_rate_pct: number;
    avg_duration_ms: number;
    total_retries: number;
  };
  system_health: {
    database: string;
    operations_adapter: string;
    overall_service_status: string;
    healthy_services: number;
    degraded_services: number;
    ai_mode: string;
    services: Array<{ name: string; status: string; p95_latency_ms: number }>;
  };
  recent_activity: AuditLog[];
}

export interface ObservabilityMetrics {
  execution_metrics: DashboardSummary["execution_metrics"];
  tool_breakdown: Array<{
    tool_name: string;
    total_calls: number;
    success_count: number;
    failure_count: number;
    avg_duration_ms: number;
    max_duration_ms: number;
    total_retries: number;
  }>;
  event_breakdown: Array<{ event_type: string; count: number }>;
  recent_failures: ToolExecution[];
  avg_workflow_steps: number;
}
