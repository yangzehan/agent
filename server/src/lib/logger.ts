import type { LogService } from "../platform/logs/log-service";
import type { LogLevel, LogWriteInput } from "../platform/logs/log-types";

export type LoggerLike = {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
  debug: (...args: unknown[]) => void;
  child?: (bindings: Record<string, unknown>) => LoggerLike;
};

export const noopLogger: LoggerLike = {
  info() {},
  warn() {},
  error() {},
  debug() {},
};

export function withLogContext(logger: LoggerLike | undefined, bindings: Record<string, unknown>): LoggerLike {
  if (logger?.child) {
    return logger.child(bindings);
  }

  return logger ?? noopLogger;
}

type StructuredLogBindings = Partial<
  Pick<LogWriteInput, "scope" | "providerId" | "instanceId" | "sessionId" | "event"> & {
    component: string;
    metadata: Record<string, unknown>;
  }
>;

const RESERVED_KEYS = new Set([
  "scope",
  "providerId",
  "instanceId",
  "sessionId",
  "event",
  "message",
  "metadata",
  "component",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
}

function normalizeMessage(args: unknown[]) {
  if (typeof args[0] === "string") {
    return {
      context: {},
      message: args[0],
    };
  }

  if (isRecord(args[0]) && typeof args[1] === "string") {
    return {
      context: args[0],
      message: args[1],
    };
  }

  if (isRecord(args[0])) {
    return {
      context: args[0],
      message: typeof args[0].message === "string" ? args[0].message : "",
    };
  }

  return {
    context: {},
    message: args
      .map((part) => (typeof part === "string" ? part : String(part)))
      .filter(Boolean)
      .join(" "),
  };
}

function buildLogInput(level: LogLevel, bindings: StructuredLogBindings, args: unknown[]): LogWriteInput {
  const { context, message } = normalizeMessage(args);
  const metadata = {
    ...(bindings.metadata ?? {}),
    ...Object.fromEntries(Object.entries(context).filter(([key]) => !RESERVED_KEYS.has(key))),
    ...(isRecord(context.metadata) ? context.metadata : {}),
  };
  const component =
    (typeof context.component === "string" ? context.component : undefined) ||
    bindings.component ||
    "app";
  const event =
    (typeof context.event === "string" && context.event.trim()) ||
    bindings.event ||
    `${component}.${slugify(message || level) || level}`;

  return {
    level,
    scope:
      (typeof context.scope === "string" && context.scope.trim()) ||
      bindings.scope ||
      "platform",
    providerId:
      (typeof context.providerId === "string" && context.providerId.trim()) ||
      bindings.providerId,
    instanceId:
      (typeof context.instanceId === "string" && context.instanceId.trim()) ||
      bindings.instanceId,
    sessionId:
      (typeof context.sessionId === "string" && context.sessionId.trim()) ||
      bindings.sessionId,
    event,
    message: message || event,
    metadata,
  };
}

export function createPlatformLogger({
  baseLogger,
  logService,
  bindings = {},
}: {
  baseLogger?: LoggerLike;
  logService?: LogService;
  bindings?: StructuredLogBindings;
} = {}): LoggerLike {
  const sink = baseLogger ?? noopLogger;

  function write(level: LogLevel, args: unknown[]) {
    sink[level](...args);

    if (!logService) {
      return;
    }

    const input = buildLogInput(level, bindings, args);
    void logService.write(input).catch((error) => {
      sink.error({ error: error instanceof Error ? error.message : String(error) }, "failed to persist platform log");
    });
  }

  return {
    debug: (...args) => {
      write("debug", args);
    },
    info: (...args) => {
      write("info", args);
    },
    warn: (...args) => {
      write("warn", args);
    },
    error: (...args) => {
      write("error", args);
    },
    child(childBindings) {
      return createPlatformLogger({
        baseLogger: sink.child ? sink.child(childBindings) : sink,
        logService,
        bindings: {
          ...bindings,
          ...childBindings,
          metadata: {
            ...(bindings.metadata ?? {}),
            ...Object.fromEntries(Object.entries(childBindings).filter(([key]) => !RESERVED_KEYS.has(key))),
            ...(isRecord(childBindings.metadata) ? childBindings.metadata : {}),
          },
        },
      });
    },
  };
}
