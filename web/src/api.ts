import type { AgentConfig, FieldId, Health, ReportSectionId, SafetyLevel, Session, WebhookEvent, WorkflowId } from "../../shared/types.ts";

export interface ConfigResponse {
  config: AgentConfig;
  options: {
    workflows: Record<WorkflowId, { label: string; fields: FieldId[] }>;
    fieldLabels: Record<FieldId, string>;
    reportSections: Record<ReportSectionId, string>;
    coreRules: { id: string; label: string; level: SafetyLevel }[];
  };
}

export interface AvatarStatus { enabled: boolean; remainingSeconds: number; sessionSeconds: number; busy: boolean }

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Vita's server can't be reached. Check that it is still running.", 0);
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error ?? "Something went wrong. Please try again.", response.status);
  return data as T;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const api = {
  health: () => request<Health>("GET", "/api/health"),
  config: () => request<ConfigResponse>("GET", "/api/config"),
  saveConfig: (config: AgentConfig) => request<ConfigResponse>("PUT", "/api/config", config),
  createSession: () => request<Session>("POST", "/api/sessions"),
  session: (id: string) => request<Session>("GET", `/api/sessions/${id}`),
  sessions: () => request<Session[]>("GET", "/api/sessions"),
  send: (id: string, text: string, inputMode: "text" | "voice", confidence?: number) =>
    request<Session>("POST", `/api/sessions/${id}/messages`, { text, inputMode, confidence }),
  updateFields: (id: string, fields: Partial<Record<FieldId, string>>) => request<Session>("PATCH", `/api/sessions/${id}/fields`, { fields }),
  confirm: (id: string) => request<Session>("POST", `/api/sessions/${id}/confirm`),
  startVoice: (id: string) => request<{ appId: string; channel: string; uid: number; token: string }>("POST", `/api/sessions/${id}/voice/start`),
  stopVoice: (id: string) => request<void>("POST", `/api/sessions/${id}/voice/stop`),
  avatar: () => request<AvatarStatus>("GET", "/api/avatar"),
  avatarSession: () => request<{ id: string; sessionToken: string; maxSeconds: number; remainingSeconds: number }>("POST", "/api/avatar/session"),
  events: () => request<WebhookEvent[]>("GET", "/api/events"),
  reset: () => request<void>("POST", "/api/demo/reset"),
};
