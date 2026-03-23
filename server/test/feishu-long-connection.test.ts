// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  makeFeishuLongConnectionClient,
  type FeishuWsClient,
  type FeishuEventDispatcher,
} from "../src/providers/feishu/feishu-long-connection";

describe("feishu long connection client", () => {
  it("registers the message event handler and reports queue depth without blocking ack", async () => {
    let registeredHandler: ((payload: unknown) => Promise<void>) | null = null;
    let resolveEvent: (() => void) | null = null;
    const onEvent = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveEvent = resolve;
        }),
    );
    const patches: Array<Record<string, unknown>> = [];

    const client = makeFeishuLongConnectionClient({
      instanceId: "instance-a",
      config: {
        appId: "app-id",
        appSecret: "app-secret",
      },
      onEvent,
      onStatusChange: (patch) => {
        patches.push(patch as Record<string, unknown>);
      },
      createWsClient: () =>
        ({
          async start({ eventDispatcher }: { eventDispatcher: FeishuEventDispatcher }) {
            registeredHandler = async (payload: unknown) => {
              await eventDispatcher.invoke({
                header: {
                  event_type: "im.message.receive_v1",
                },
                event: payload,
              });
            };
          },
          close() {},
        }) satisfies FeishuWsClient,
      createEventDispatcher: () => {
        const handlers = new Map<string, (payload: unknown) => Promise<void> | void>();
        return {
          register(nextHandlers) {
            Object.entries(nextHandlers).forEach(([eventType, handler]) => {
              handlers.set(eventType, handler);
            });
            return this;
          },
          async invoke(payload) {
            const eventType = String((payload as { header?: { event_type?: string } }).header?.event_type || "");
            const handler = handlers.get(eventType);
            await handler?.((payload as { event?: unknown }).event);
          },
        };
      },
    });

    await client.start();
    expect(registeredHandler).not.toBeNull();
    if (!registeredHandler) {
      throw new Error("registeredHandler missing");
    }
    await (registeredHandler as (payload: unknown) => Promise<void>)({ hello: "world" });

    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(patches).toContainEqual({ queuedSessions: 1 });
    expect(patches).toContainEqual({ lastError: "" });

    if (!resolveEvent) {
      throw new Error("resolveEvent missing");
    }
    (resolveEvent as () => void)();
    await Promise.resolve();
    await Promise.resolve();

    expect(patches).toContainEqual({ queuedSessions: 0 });
  });

  it("surfaces asynchronous handler failures through runtime status patches", async () => {
    let handler: ((payload: unknown) => Promise<void>) | null = null;
    const patches: Array<Record<string, unknown>> = [];

    const client = makeFeishuLongConnectionClient({
      instanceId: "instance-a",
      config: {
        appId: "app-id",
        appSecret: "app-secret",
      },
      onEvent: async () => {
        throw new Error("boom");
      },
      onStatusChange: (patch) => {
        patches.push(patch as Record<string, unknown>);
      },
      createWsClient: () =>
        ({
          async start({ eventDispatcher }: { eventDispatcher: FeishuEventDispatcher }) {
            handler = async (payload: unknown) => {
              await eventDispatcher.invoke({
                header: {
                  event_type: "im.message.receive_v1",
                },
                event: payload,
              });
            };
          },
          close() {},
        }) satisfies FeishuWsClient,
      createEventDispatcher: () => {
        const handlers = new Map<string, (payload: unknown) => Promise<void> | void>();
        return {
          register(nextHandlers) {
            Object.entries(nextHandlers).forEach(([eventType, nextHandler]) => {
              handlers.set(eventType, nextHandler);
            });
            return this;
          },
          async invoke(payload) {
            const eventType = String((payload as { header?: { event_type?: string } }).header?.event_type || "");
            await handlers.get(eventType)?.((payload as { event?: unknown }).event);
          },
        };
      },
    });

    await client.start();
    expect(handler).not.toBeNull();
    if (!handler) {
      throw new Error("handler missing");
    }
    await (handler as (payload: unknown) => Promise<void>)({ hello: "world" });
    await Promise.resolve();
    await Promise.resolve();

    expect(patches).toContainEqual({ lastError: "boom" });
    expect(patches).toContainEqual({ queuedSessions: 0 });
  });
});
