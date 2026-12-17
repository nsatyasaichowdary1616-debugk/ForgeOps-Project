import type {
  AgentStatus,
  ApprovalRequest,
  AuditLog,
  DashboardSummary,
  IncidentTicket,
  KnowledgeDocument,
  KnowledgeQueryResponse,
  ObservabilityMetrics,
  OperationalRequest,
  PaginatedResponse,
  TokenResponse,
  ToolCatalogItem,
  ToolExecution,
  User,
  UserRole,
  WorkflowRun,
} from "../types/api";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api/v1";
const TOKEN_KEY = "forgeops_access_token";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let parsed: any = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { detail: text };
    }
  }

  if (!res.ok) {
    const detail =
      typeof parsed?.detail === "string"
        ? parsed.detail
        : Array.isArray(parsed?.detail)
          ? parsed.detail.map((d: any) => d.msg || JSON.stringify(d)).join("; ")
          : `Request failed (${res.status})`;
    throw new ApiError(detail, res.status);
  }
  return parsed as T;
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<TokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  register: (email: string, full_name: string, password: string) =>
    request<User>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, full_name, password }),
    }),
  me: () => request<User>("/auth/me"),
  logout: () => request<{ status: string }>("/auth/logout", { method: "POST" }),
  getAiHealth: () =>
    request<{
      openai_configured: boolean;
      ai_mode: string;
      strict_mode: boolean;
      chat_model: string;
      embedding_model: string;
      base_url: string;
    }>("/health/ai"),
  verifyAiConnectivity: () =>
    request<{
      status: string;
      llm_ok: boolean;
      embeddings_ok: boolean;
      detail?: string;
      errors?: string[];
    }>("/health/ai/verify", { method: "POST" }),

  // Users & RBAC
  listUsers: () => request<User[]>("/users?limit=100"),
  createUser: (payload: {
    email: string;
    full_name: string;
    password: string;
    role: UserRole;
  }) =>
    request<User>("/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateUserRole: (userId: string, role: UserRole) =>
    request<User>(`/users/${userId}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),
  updateUserStatus: (userId: string, is_active: boolean) =>
    request<User>(`/users/${userId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ is_active }),
    }),

  // Dashboard & Observability & Demo
  getDashboardSummary: (scope: "all" | "live" | "demo" = "all", signal?: AbortSignal) =>
    request<DashboardSummary>(`/dashboard/summary?data_scope=${scope}`, { signal }),
  getObservabilityMetrics: (signal?: AbortSignal) =>
    request<ObservabilityMetrics>("/observability/metrics", { signal }),
  seedDemo: () =>
    request<{ seeded: boolean; message: string }>("/demo/seed", {
      method: "POST",
    }),
  clearDemo: () =>
    request<Record<string, number>>("/demo/clear", {
      method: "DELETE",
    }),

  // Requests
  listRequests: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== "" && v !== "all")
    ).toString();
    return request<PaginatedResponse<OperationalRequest>>(
      `/requests${qs ? `?${qs}` : ""}`
    );
  },
  createRequest: (payload: {
    title: string;
    description: string;
    category: string;
    priority: string;
    target_service?: string;
  }) =>
    request<OperationalRequest>("/requests", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateRequest: (
    requestId: string,
    payload: {
      category?: string;
      priority?: string;
      target_service?: string;
      cancel?: boolean;
      reason?: string;
    }
  ) =>
    request<OperationalRequest>(`/requests/${requestId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  runWorkflow: (requestId: string) =>
    request<WorkflowRun>(`/requests/${requestId}/run`, {
      method: "POST",
    }),

  // Workflows & Agents
  listWorkflows: (status?: string, signal?: AbortSignal) =>
    request<PaginatedResponse<WorkflowRun>>(
      `/workflows${status && status !== "all" ? `?status=${status}` : ""}`,
      { signal }
    ),
  cancelWorkflow: (workflowId: string, reason?: string) =>
    request<WorkflowRun>(
      `/workflows/${workflowId}/cancel${
        reason ? `?reason=${encodeURIComponent(reason)}` : ""
      }`,
      { method: "POST" }
    ),
  listAgents: (signal?: AbortSignal) => request<AgentStatus[]>("/agents/status", { signal }),

  // Approvals
  listApprovals: (status?: string) =>
    request<ApprovalRequest[]>(
      `/approvals${status && status !== "all" ? `?status=${status}` : ""}`
    ),
  approveAction: (approvalId: string, comment?: string) =>
    request<ApprovalRequest>(`/approvals/${approvalId}/approve`, {
      method: "POST",
      body: JSON.stringify({ comment: comment || null }),
    }),
  rejectAction: (approvalId: string, comment: string) =>
    request<ApprovalRequest>(`/approvals/${approvalId}/reject`, {
      method: "POST",
      body: JSON.stringify({ comment }),
    }),

  // Knowledge Center
  listDocuments: () => request<KnowledgeDocument[]>("/knowledge/documents"),
  uploadDocument: (file: File, category: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("category", category);
    return request<KnowledgeDocument>("/knowledge/documents", {
      method: "POST",
      body: form,
    });
  },
  deleteDocument: (docId: string) =>
    request<void>(`/knowledge/documents/${docId}`, { method: "DELETE" }),
  queryKnowledge: (query: string, top_k = 4) =>
    request<KnowledgeQueryResponse>("/knowledge/query", {
      method: "POST",
      body: JSON.stringify({ query, top_k }),
    }),

  // Tools & Incidents
  listTools: (signal?: AbortSignal) => request<ToolCatalogItem[]>("/tools", { signal }),
  executeTool: (toolName: string, argumentsObj: Record<string, any>) =>
    request<ToolExecution>(`/tools/${toolName}/execute`, {
      method: "POST",
      body: JSON.stringify({ arguments: argumentsObj }),
    }),
  listToolExecutions: (signal?: AbortSignal) =>
    request<PaginatedResponse<ToolExecution>>("/tools/executions?limit=50", { signal }),
  listIncidents: (signal?: AbortSignal) =>
    request<IncidentTicket[]>("/tools/incidents", { signal }),

  // Audit Logs
  listAuditLogs: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== "" && v !== "all")
    ).toString();
    return request<PaginatedResponse<AuditLog>>(
      `/audit-logs${qs ? `?${qs}` : ""}`
    );
  },
};
