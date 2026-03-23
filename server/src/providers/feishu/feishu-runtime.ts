import type { ProviderInstance } from "../../repositories/instance-repository";
import { type LoggerLike, withLogContext } from "../../lib/logger";
import { FeishuClient, normalizeFeishuClientConfig, type FeishuClientConfig } from "./feishu-client";
import { noopFeishuEventHandler, type FeishuEventHandler, type FeishuEventPayload } from "./feishu-event-handler";
import { makeFeishuLongConnectionClient } from "./feishu-long-connection";

export type FeishuRuntimeStatus = {
  enabled: boolean;
  connected: boolean;
  lastError: string;
  lastStartAt: string | null;
  lastEventAt: string | null;
  queuedSessions: number;
};

export type FeishuLongConnectionClient = {
  start(): Promise<void>;
  stop(): Promise<void>;
};

export type FeishuLongConnectionFactory = (input: {
  instanceId: string;
  config: FeishuClientConfig;
  client: FeishuClient;
  onEvent: FeishuEventHandler;
  onStatusChange: (patch: Partial<Pick<FeishuRuntimeStatus, "connected" | "lastError" | "queuedSessions">>) => void;
}) => FeishuLongConnectionClient;

export type FeishuRuntime = {
  start(): Promise<FeishuRuntimeStatus>;
  stop(): Promise<FeishuRuntimeStatus>;
  dispatchEvent(event: FeishuEventPayload): Promise<void>;
  getStatus(): FeishuRuntimeStatus;
};

export type FeishuRuntimeFactory = (input: {
  instance: ProviderInstance;
  onEvent: FeishuEventHandler;
}) => FeishuRuntime;

type MakeFeishuRuntimeOptions = {
  instanceId: string;
  config: Record<string, unknown>;
  eventHandler?: FeishuEventHandler;
  longConnectionFactory?: FeishuLongConnectionFactory;
  client?: FeishuClient;
  now?: () => string;
  logger?: LoggerLike;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createFeishuRuntimeStatus(overrides: Partial<FeishuRuntimeStatus> = {}): FeishuRuntimeStatus {
  return {
    enabled: false,
    connected: false,
    lastError: "",
    lastStartAt: null,
    lastEventAt: null,
    queuedSessions: 0,
    ...overrides,
  };
}

export function makeFeishuRuntime({
  instanceId,
  config,
  eventHandler = noopFeishuEventHandler,
  longConnectionFactory,
  client,
  now = () => new Date().toISOString(),
  logger,
}: MakeFeishuRuntimeOptions): FeishuRuntime {
  const log = withLogContext(logger, {
    scope: "provider-runtime",
    providerId: "feishu",
    instanceId,
    component: "feishu-runtime",
  });
  const clientConfig = normalizeFeishuClientConfig(config);
  const feishuClient = client ?? new FeishuClient(clientConfig);
  const createLongConnection =
    longConnectionFactory ??
    ((input) =>
      makeFeishuLongConnectionClient({
        ...input,
        onEvent: async (event) => {
          await input.onEvent(event);
        },
        logger,
      }));
  let longConnectionClient: FeishuLongConnectionClient | null = null;
  let status = createFeishuRuntimeStatus();

  function applyStatusPatch(patch: Partial<Pick<FeishuRuntimeStatus, "connected" | "lastError" | "queuedSessions">>) {
    status = {
      ...status,
      ...patch,
    };
  }

  const onEvent: FeishuEventHandler = async (event) => {
    const eventType =
      typeof (event as { header?: { event_type?: unknown } }).header?.event_type === "string"
        ? ((event as { header?: { event_type?: string } }).header?.event_type ?? undefined)
        : undefined;
    status = {
      ...status,
      lastEventAt: now(),
    };
    try {
      await eventHandler(event);
      status = {
        ...status,
        lastError: "",
      };
      log.info(
        {
          event: "provider.event.processed",
          metadata: {
            eventType,
          },
        },
        "processed Feishu runtime event",
      );
    } catch (error) {
      status = {
        ...status,
        lastError: errorMessage(error),
      };
      log.error(
        {
          event: "provider.event.failed",
          metadata: {
            error: errorMessage(error),
          },
        },
        "failed to process Feishu runtime event",
      );
      throw error;
    }
  };

  return {
    async start() {
      if (status.connected) {
        return { ...status };
      }

      longConnectionClient =
        longConnectionClient ??
        createLongConnection({
          instanceId,
          config: clientConfig,
          client: feishuClient,
          onEvent,
          onStatusChange: applyStatusPatch,
        });

      status = {
        ...status,
        enabled: true,
        connected: false,
        lastError: "",
        lastStartAt: now(),
      };

      try {
        await longConnectionClient.start();
        status = {
          ...status,
          enabled: true,
          connected: true,
          lastError: "",
        };
        log.info(
          {
            event: "runtime.started",
            metadata: {
              connected: true,
            },
          },
          "started Feishu runtime",
        );
        return { ...status };
      } catch (error) {
        status = {
          ...status,
          enabled: true,
          connected: false,
          lastError: errorMessage(error),
        };
        log.error(
          {
            event: "runtime.start_failed",
            metadata: {
              error: errorMessage(error),
            },
          },
          "failed to start Feishu runtime",
        );
        throw error;
      }
    },

    async stop() {
      if (!longConnectionClient) {
        status = {
          ...status,
          enabled: false,
          connected: false,
          lastError: "",
        };
        return { ...status };
      }

      try {
        await longConnectionClient.stop();
        status = {
          ...status,
          enabled: false,
          connected: false,
          lastError: "",
        };
        log.info(
          {
            event: "runtime.stopped",
          },
          "stopped Feishu runtime",
        );
      } catch (error) {
        status = {
          ...status,
          enabled: false,
          lastError: errorMessage(error),
        };
        log.error(
          {
            event: "runtime.stop_failed",
            metadata: {
              error: errorMessage(error),
            },
          },
          "failed to stop Feishu runtime",
        );
      }
      return { ...status };
    },

    async dispatchEvent(event) {
      await onEvent(event);
    },

    getStatus() {
      return { ...status };
    },
  };
}
