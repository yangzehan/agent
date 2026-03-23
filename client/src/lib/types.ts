export type ProviderStatus = "available" | "coming-soon";

export type ProviderSummary = {
  id: string;
  name: string;
  status: ProviderStatus;
  description: string;
  instanceCount?: number;
  capabilities?: {
    supportsHistory: boolean;
    supportsRealtime: boolean;
    supportsWebChat: boolean;
  } | null;
  instanceConfigSchema?: Record<string, unknown> | null;
  instanceUiSchema?: Record<string, unknown> | null;
};

export type DashboardCard = {
  id: string;
  title: string;
  href: string;
  providerCount?: number;
};

export type RuntimeState = {
  enabled: boolean;
  connected: boolean;
  lastError: string;
  lastStartAt: string | null;
  lastEventAt: string | null;
  queuedSessions: number;
};

export type ProviderBindings = {
  codexSessionId: string | null;
  codexSessionLabel: string | null;
  bindingUpdatedAt: string | null;
  bindingSource: "manual" | "auto" | null;
};

export type ProviderInstance = {
  id: string;
  provider: string;
  name: string;
  enabled: boolean;
  retentionDays: number;
  config: Record<string, unknown>;
  runtime: Record<string, unknown>;
  sessions: Record<string, unknown>;
  history: Record<string, unknown>;
  bindings: ProviderBindings;
  createdAt: string;
  updatedAt: string;
};

export type InstanceSummary = {
  instance: ProviderInstance;
  runtime: RuntimeState;
};

export type ConversationSession = {
  id: string;
  instanceId: string;
  channel: string;
  sessionKey: string;
  chatType: string;
  chatId: string;
  userId: string;
  codexThreadId: string | null;
  updatedAt: string;
};

export type MessageRecord = {
  id: string;
  instanceId: string;
  sessionId: string;
  source: "feishu" | "web-chat" | "system";
  role: "user" | "assistant" | "system";
  text: string;
  timestamp: string;
  metadata: Record<string, unknown>;
};

export type FeishuHistoryItem = {
  messageId: string;
  sessionId: string;
  sessionKey: string;
  chatType: string;
  chatId: string;
  userId: string;
  role: string;
  text: string;
  timestamp: string;
  ageDays: number;
  metadata: Record<string, unknown>;
};

export type CodexSessionSummary = {
  id: string;
  title: string | null;
  summary: string | null;
  label: string;
  updatedAt: string;
  source: "local";
};

export type PlatformLogRecord = {
  id: string;
  timestamp: string;
  level: "debug" | "info" | "warn" | "error";
  scope: string;
  providerId?: string;
  instanceId?: string;
  sessionId?: string;
  event: string;
  message: string;
  metadata: Record<string, unknown>;
};

export type DashboardResponse = {
  cards: DashboardCard[];
};

export type ProvidersResponse = {
  providers: ProviderSummary[];
};

export type ProviderResponse = {
  provider: ProviderSummary;
};

export type ProviderInstancesResponse = {
  instances: InstanceSummary[];
};

export type ChatResponse = {
  session: ConversationSession | null;
  messages: MessageRecord[];
};

export type ChatSendResponse = {
  sessionId: string;
  threadId: string | null;
  messages: MessageRecord[];
};

export type HistoryResponse = {
  history: FeishuHistoryItem[];
};

export type BindingsResponse = {
  bindings: ProviderBindings;
};

export type CodexSessionsResponse =
  | {
      ok: true;
      sessions: CodexSessionSummary[];
    }
  | {
      ok: false;
      sessions: CodexSessionSummary[];
      error: {
        code: string;
        message: string;
      };
    };

export type LogsResponse = {
  logs: PlatformLogRecord[];
};

export type LogFilters = {
  q?: string;
  level?: string;
  scope?: string;
  providerId?: string;
  instanceId?: string;
  startTime?: string;
  endTime?: string;
};

export type CheckResponse = {
  ok: boolean;
  checks: {
    codex: {
      ok: boolean;
      version: string;
      workdirExists: boolean;
      workdirIsDirectory: boolean;
      code: number | null;
      stderr: string;
    };
    feishu: {
      ok: boolean;
      expiresAt?: number;
      error?: string;
    };
    runtime: RuntimeState | null;
  };
};
