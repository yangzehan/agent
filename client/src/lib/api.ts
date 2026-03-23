import type {
  BindingsResponse,
  ChatResponse,
  ChatSendResponse,
  CheckResponse,
  CodexSessionsResponse,
  DashboardResponse,
  FeishuHistoryItem,
  HistoryResponse,
  InstanceSummary,
  LogFilters,
  LogsResponse,
  ProviderInstancesResponse,
  ProviderResponse,
  ProvidersResponse,
} from "./types";

type RequestError = Error & {
  validation?: { fieldErrors?: Record<string, string[]>; formErrors?: string[] };
};

function buildUrl(pathname: string, query?: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  Object.entries(query ?? {}).forEach(([key, value]) => {
    if (value) {
      params.set(key, value);
    }
  });

  const suffix = params.toString();
  return suffix ? `${pathname}?${suffix}` : pathname;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers ?? {});
  headers.set("Accept", "application/json");

  const hasBody = init?.body !== undefined;
  const isFormDataBody = typeof FormData !== "undefined" && init?.body instanceof FormData;

  if (hasBody && !isFormDataBody && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, {
    ...init,
    headers,
  });

  const payload = (await response.json()) as T & {
    error?: string;
    validation?: { fieldErrors?: Record<string, string[]>; formErrors?: string[] };
  };

  if (!response.ok) {
    const error = new Error(payload.error || "Request failed") as RequestError;
    error.validation = payload.validation;
    throw error;
  }

  return payload;
}

export function getDashboard() {
  return requestJson<DashboardResponse>("/api/dashboard");
}

export function getProviders() {
  return requestJson<ProvidersResponse>("/api/providers");
}

export function getProvider(providerId: string) {
  return requestJson<ProviderResponse>(`/api/providers/${providerId}`);
}

export function getProviderInstances(providerId: string) {
  return requestJson<ProviderInstancesResponse>(`/api/providers/${providerId}/instances`);
}

export function createProviderInstance(
  providerId: string,
  input: {
    name?: string;
    enabled?: boolean;
    retentionDays?: number;
    config?: Record<string, unknown>;
  },
) {
  return requestJson<InstanceSummary>(`/api/providers/${providerId}/instances`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getProviderInstance(providerId: string, instanceId: string) {
  return requestJson<InstanceSummary>(`/api/providers/${providerId}/instances/${instanceId}`);
}

export function updateProviderInstance(providerId: string, instanceId: string, input: Record<string, unknown>) {
  return requestJson<InstanceSummary>(`/api/providers/${providerId}/instances/${instanceId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function duplicateProviderInstance(providerId: string, instanceId: string) {
  return requestJson<InstanceSummary>(`/api/providers/${providerId}/instances/${instanceId}/duplicate`, {
    method: "POST",
  });
}

export function deleteProviderInstance(providerId: string, instanceId: string) {
  return requestJson<{ ok: true; runtimeStopped: boolean }>(`/api/providers/${providerId}/instances/${instanceId}`, {
    method: "DELETE",
  });
}

export function startProviderInstance(providerId: string, instanceId: string) {
  return requestJson<InstanceSummary>(`/api/providers/${providerId}/instances/${instanceId}/start`, {
    method: "POST",
  });
}

export function stopProviderInstance(providerId: string, instanceId: string) {
  return requestJson<InstanceSummary>(`/api/providers/${providerId}/instances/${instanceId}/stop`, {
    method: "POST",
  });
}

export function checkProviderInstance(providerId: string, instanceId: string) {
  return requestJson<CheckResponse>(`/api/providers/${providerId}/instances/${instanceId}/check`, {
    method: "POST",
  });
}

export function getProviderBindings(providerId: string, instanceId: string) {
  return requestJson<BindingsResponse>(`/api/providers/${providerId}/instances/${instanceId}/bindings`);
}

export function updateProviderBindings(
  providerId: string,
  instanceId: string,
  input: { codexSessionId: string | null },
) {
  return requestJson<InstanceSummary>(`/api/providers/${providerId}/instances/${instanceId}/bindings`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function getCodexSessions() {
  return requestJson<CodexSessionsResponse>("/api/codex/sessions");
}

export function getInstanceChat(providerId: string, instanceId: string) {
  return requestJson<ChatResponse>(`/api/providers/${providerId}/instances/${instanceId}/chat`);
}

export function sendInstanceChat(providerId: string, instanceId: string, prompt: string) {
  return requestJson<ChatSendResponse>(`/api/providers/${providerId}/instances/${instanceId}/chat`, {
    method: "POST",
    body: JSON.stringify({ prompt }),
  });
}

export function resetInstanceChat(providerId: string, instanceId: string) {
  return requestJson<{ ok: true }>(`/api/providers/${providerId}/instances/${instanceId}/chat`, {
    method: "DELETE",
  });
}

export async function getInstanceHistory(providerId: string, instanceId: string): Promise<FeishuHistoryItem[]> {
  const payload = await requestJson<HistoryResponse>(`/api/providers/${providerId}/instances/${instanceId}/history`);
  return payload.history;
}

export function getLogs(filters: LogFilters = {}) {
  return requestJson<LogsResponse>(buildUrl("/api/logs", {
    q: filters.q,
    level: filters.level,
    scope: filters.scope,
    providerId: filters.providerId,
    instanceId: filters.instanceId,
    startTime: filters.startTime,
    endTime: filters.endTime,
  }));
}

export function createLogsStream(filters: LogFilters = {}) {
  return new EventSource(
    buildUrl("/api/logs/stream", {
      q: filters.q,
      level: filters.level,
      scope: filters.scope,
      providerId: filters.providerId,
      instanceId: filters.instanceId,
      startTime: filters.startTime,
      endTime: filters.endTime,
    }),
  );
}

export function getFeishuInstances() {
  return getProviderInstances("feishu");
}

export function createFeishuInstance(input: {
  name?: string;
  retentionDays?: number;
  config?: Record<string, unknown>;
}) {
  return createProviderInstance("feishu", input);
}

export function getFeishuInstance(instanceId: string) {
  return getProviderInstance("feishu", instanceId);
}

export function updateFeishuInstance(instanceId: string, input: Record<string, unknown>) {
  return updateProviderInstance("feishu", instanceId, input);
}

export function duplicateFeishuInstance(instanceId: string) {
  return duplicateProviderInstance("feishu", instanceId);
}

export function deleteFeishuInstance(instanceId: string) {
  return deleteProviderInstance("feishu", instanceId);
}

export function startFeishuInstance(instanceId: string) {
  return startProviderInstance("feishu", instanceId);
}

export function stopFeishuInstance(instanceId: string) {
  return stopProviderInstance("feishu", instanceId);
}

export function checkFeishuInstance(instanceId: string) {
  return checkProviderInstance("feishu", instanceId);
}
