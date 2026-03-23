import * as Lark from "@larksuiteoapi/node-sdk";
import { type LoggerLike, withLogContext } from "../../lib/logger";
import type { FeishuClientConfig } from "./feishu-client";

export type FeishuEventDispatcher = {
  register(handlers: Record<string, (payload: unknown) => Promise<void> | void>): FeishuEventDispatcher;
  invoke(payload: unknown): Promise<unknown>;
};

export type FeishuWsClient = {
  start(params: { eventDispatcher: FeishuEventDispatcher }): Promise<void>;
  close(params?: { force?: boolean }): void;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function makeFeishuLongConnectionClient({
  instanceId,
  config,
  onEvent,
  onStatusChange,
  logger,
  createWsClient,
  createEventDispatcher,
}: {
  instanceId: string;
  config: FeishuClientConfig;
  onEvent: (event: Record<string, unknown>) => Promise<void> | void;
  onStatusChange: (patch: Partial<{ connected: boolean; lastError: string; queuedSessions: number }>) => void;
  logger?: LoggerLike;
  createWsClient?: () => FeishuWsClient;
  createEventDispatcher?: () => FeishuEventDispatcher;
}) {
  const log = withLogContext(logger, {
    component: "feishu-long-connection",
    instanceId,
  });
  let queueDepth = 0;
  let wsClient: FeishuWsClient | null = null;

  function updateQueue(nextDepth: number) {
    queueDepth = Math.max(0, nextDepth);
    onStatusChange({
      queuedSessions: queueDepth,
    });
  }

  function buildDispatcher() {
    return (
      createEventDispatcher?.() ??
      (new Lark.EventDispatcher({
        loggerLevel: Lark.LoggerLevel.info,
      }) as unknown as FeishuEventDispatcher)
    );
  }

  function buildWsClient() {
    const appId = String(config.appId || "").trim();
    const appSecret = String(config.appSecret || "").trim();
    if (!appId || !appSecret) {
      throw new Error("Feishu long connection requires appId and appSecret.");
    }

    return (
      createWsClient?.() ??
      (new Lark.WSClient({
        appId,
        appSecret,
        loggerLevel: Lark.LoggerLevel.info,
      }) as unknown as FeishuWsClient)
    );
  }

  return {
    async start() {
      if (wsClient) {
        return;
      }

      const dispatcher = buildDispatcher().register({
        "im.message.receive_v1": (payload: unknown) => {
          updateQueue(queueDepth + 1);
          onStatusChange({ lastError: "" });
          log.info({ event: "provider.connection.received", eventType: "im.message.receive_v1" }, "received Feishu long-connection event");
          const normalizedPayload = {
            header: {
              event_type: "im.message.receive_v1",
            },
            event: payload,
          };

          void Promise.resolve(onEvent(normalizedPayload as Record<string, unknown>))
            .catch((error) => {
              const message = errorMessage(error);
              onStatusChange({ lastError: message });
              log.error({ event: "provider.connection.process_failed", error: message }, "failed to process Feishu long-connection event");
            })
            .finally(() => {
              updateQueue(queueDepth - 1);
            });
        },
      });

      wsClient = buildWsClient();
      await wsClient.start({
        eventDispatcher: dispatcher,
      });
      onStatusChange({ lastError: "" });
      log.info({ event: "provider.connection.started" }, "Feishu long connection started");
    },

    async stop() {
      if (!wsClient) {
        updateQueue(0);
        onStatusChange({ connected: false });
        return;
      }

      wsClient.close({ force: true });
      wsClient = null;
      updateQueue(0);
      onStatusChange({
        connected: false,
        lastError: "",
      });
      log.info({ event: "provider.connection.stopped" }, "Feishu long connection stopped");
    },
  };
}
