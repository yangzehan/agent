import crypto from "node:crypto";

export const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;
export const LOG_SCOPES = ["platform", "provider-runtime", "provider-event", "chat", "codex", "history"] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];
export type LogScope = (typeof LOG_SCOPES)[number] | string;

export type LogRecord = {
  id: string;
  timestamp: string;
  level: LogLevel;
  scope: LogScope;
  providerId?: string;
  instanceId?: string;
  sessionId?: string;
  event: string;
  message: string;
  metadata: Record<string, unknown>;
};

export type LogWriteInput = {
  level: LogLevel;
  scope: LogScope;
  providerId?: string;
  instanceId?: string;
  sessionId?: string;
  event: string;
  message: string;
  metadata?: Record<string, unknown>;
};

export type LogQuery = {
  q?: string;
  level?: LogLevel;
  scope?: string;
  providerId?: string;
  instanceId?: string;
  sessionId?: string;
  startTime?: string;
  endTime?: string;
  limit?: number;
};

function parseTimestamp(value: string | undefined) {
  if (!value) {
    return null;
  }

  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function normalizeOptionalString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function createLogRecord(input: LogWriteInput): LogRecord {
  return {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    level: input.level,
    scope: input.scope,
    providerId: normalizeOptionalString(input.providerId),
    instanceId: normalizeOptionalString(input.instanceId),
    sessionId: normalizeOptionalString(input.sessionId),
    event: input.event.trim(),
    message: input.message.trim(),
    metadata: { ...(input.metadata ?? {}) },
  };
}

export function matchesLogQuery(record: LogRecord, query: LogQuery) {
  const recordTimestamp = parseTimestamp(record.timestamp);
  const startTime = parseTimestamp(query.startTime);
  const endTime = parseTimestamp(query.endTime);

  if (query.level && record.level !== query.level) {
    return false;
  }

  if (query.scope && record.scope !== query.scope) {
    return false;
  }

  if (query.providerId && record.providerId !== query.providerId) {
    return false;
  }

  if (query.instanceId && record.instanceId !== query.instanceId) {
    return false;
  }

  if (query.sessionId && record.sessionId !== query.sessionId) {
    return false;
  }

  if (startTime !== null && recordTimestamp !== null && recordTimestamp < startTime) {
    return false;
  }

  if (endTime !== null && recordTimestamp !== null && recordTimestamp > endTime) {
    return false;
  }

  if (query.q) {
    const needle = query.q.trim().toLowerCase();
    if (needle) {
      const haystack = [record.message, record.event, JSON.stringify(record.metadata)].join(" ").toLowerCase();
      if (!haystack.includes(needle)) {
        return false;
      }
    }
  }

  return true;
}
