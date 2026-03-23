// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type FeishuEventHandler,
  type FeishuRuntime,
  type FeishuRuntimeFactory,
  makeInstanceRuntimeManager,
} from "../src/runtime/instance-runtime-manager";
import { FeishuClient } from "../src/providers/feishu/feishu-client";
import { makeFeishuRuntime } from "../src/providers/feishu/feishu-runtime";
import { makeInstanceRepository, type ProviderInstance } from "../src/repositories/instance-repository";
import { makeRuntimeStateStore } from "../src/repositories/runtime-state-store";

const tempDirs: string[] = [];

async function makeTmpDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "runtime-manager-test-"));
  tempDirs.push(dir);
  return dir;
}

function buildInstance(input: Partial<ProviderInstance> & Pick<ProviderInstance, "id" | "enabled">): ProviderInstance {
  const timestamp = new Date().toISOString();

  return {
    id: input.id,
    provider: "feishu",
    name: input.name ?? input.id,
    enabled: input.enabled,
    retentionDays: 4,
    config: input.config ?? {},
    runtime: input.runtime ?? {},
    sessions: input.sessions ?? {},
    history: input.history ?? {},
    bindings: input.bindings ?? {
      codexSessionId: null,
      codexSessionLabel: null,
      bindingUpdatedAt: null,
      bindingSource: null,
    },
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

async function saveInstances(rootDir: string, instances: ProviderInstance[]) {
  const repo = makeInstanceRepository(rootDir);
  await repo.saveMany(instances);
  return repo;
}

describe("instance runtime manager", () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it("starts only enabled instances on boot and isolates failures", async () => {
    const rootDir = await makeTmpDir();
    const repo = await saveInstances(rootDir, [
      buildInstance({ id: "ok", enabled: true }),
      buildInstance({ id: "off", enabled: false }),
      buildInstance({ id: "bad", enabled: true }),
    ]);

    const manager = makeInstanceRuntimeManager({
      instanceRepository: repo,
      runtimeStateStore: makeRuntimeStateStore(),
      runtimeFactory: ({ instance, onEvent }) => makeFakeRuntime({ instanceId: instance.id, onEvent }),
    });

    await manager.startEnabledInstances();

    expect(manager.getStatus("ok")).toMatchObject({
      enabled: true,
      connected: true,
      lastError: "",
    });
    expect(manager.getStatus("off")).toMatchObject({
      enabled: false,
      connected: false,
    });
    expect(manager.getStatus("bad")?.lastError).toContain("boom");
  });

  it("persists enabled state when starting and stopping an instance", async () => {
    const rootDir = await makeTmpDir();
    const repo = await saveInstances(rootDir, [buildInstance({ id: "instance-a", enabled: false })]);

    const manager = makeInstanceRuntimeManager({
      instanceRepository: repo,
      runtimeStateStore: makeRuntimeStateStore(),
      runtimeFactory: ({ instance, onEvent }) => makeFakeRuntime({ instanceId: instance.id, onEvent }),
    });

    await manager.start("instance-a");
    expect((await repo.getById("instance-a"))?.enabled).toBe(true);
    expect(manager.getStatus("instance-a")).toMatchObject({
      enabled: true,
      connected: true,
    });

    await manager.stop("instance-a");
    expect((await repo.getById("instance-a"))?.enabled).toBe(false);
    expect(manager.getStatus("instance-a")).toMatchObject({
      enabled: false,
      connected: false,
    });
  });

  it("routes Feishu events only to the matching instance handler", async () => {
    const rootDir = await makeTmpDir();
    const repo = await saveInstances(rootDir, [
      buildInstance({ id: "instance-a", enabled: true }),
      buildInstance({ id: "instance-b", enabled: true }),
    ]);

    const handlers = new Map<string, ReturnType<typeof vi.fn>>();
    const runtimeFactory: FeishuRuntimeFactory = ({ instance, onEvent }) =>
      makeFakeRuntime({
        instanceId: instance.id,
        onEvent,
      });

    handlers.set("instance-a", vi.fn());
    handlers.set("instance-b", vi.fn());

    const manager = makeInstanceRuntimeManager({
      instanceRepository: repo,
      runtimeStateStore: makeRuntimeStateStore(),
      runtimeFactory,
      eventHandlerFactory: (instanceId) => {
        const handler = handlers.get(instanceId);
        if (!handler) {
          throw new Error(`Missing handler for ${instanceId}`);
        }

        return async (event) => {
          (handler as unknown as (value: unknown) => void)(event);
        };
      },
    });

    await manager.startEnabledInstances();
    await manager.dispatchEvent("instance-a", fakeFeishuEvent("hello"));

    expect(handlers.get("instance-a")).toHaveBeenCalledTimes(1);
    expect(handlers.get("instance-b")).not.toHaveBeenCalled();
  });

  it("rebuilds a runtime from fresh persisted config after stop", async () => {
    const rootDir = await makeTmpDir();
    const repo = await saveInstances(rootDir, [
      buildInstance({
        id: "instance-a",
        enabled: false,
        config: {
          appId: "before",
        },
      }),
    ]);

    const seenConfigs: string[] = [];
    const manager = makeInstanceRuntimeManager({
      instanceRepository: repo,
      runtimeStateStore: makeRuntimeStateStore(),
      runtimeFactory: ({ instance, onEvent }) => {
        seenConfigs.push(String(instance.config.appId));
        return makeFakeRuntime({
          instanceId: instance.id,
          onEvent,
        });
      },
    });

    await manager.start("instance-a");
    await manager.stop("instance-a");
    await repo.update("instance-a", {
      config: {
        appId: "after",
      },
    });
    await manager.start("instance-a");

    expect(seenConfigs).toEqual(["before", "after"]);
  });

  it("records stop failures without pretending the runtime disconnected", async () => {
    const rootDir = await makeTmpDir();
    const repo = await saveInstances(rootDir, [buildInstance({ id: "instance-a", enabled: true })]);

    const manager = makeInstanceRuntimeManager({
      instanceRepository: repo,
      runtimeStateStore: makeRuntimeStateStore(),
      runtimeFactory: () => ({
        async start() {
          return {
            enabled: true,
            connected: true,
            lastError: "",
            lastStartAt: new Date().toISOString(),
            lastEventAt: null,
            queuedSessions: 0,
          };
        },
        async stop() {
          return {
            enabled: false,
            connected: true,
            lastError: "stop failed",
            lastStartAt: new Date().toISOString(),
            lastEventAt: null,
            queuedSessions: 1,
          };
        },
        async dispatchEvent() {
          return undefined;
        },
        getStatus() {
          return {
            enabled: true,
            connected: true,
            lastError: "",
            lastStartAt: new Date().toISOString(),
            lastEventAt: null,
            queuedSessions: 0,
          };
        },
      }),
    });

    await manager.start("instance-a");
    const status = await manager.stop("instance-a");

    expect((await repo.getById("instance-a"))?.enabled).toBe(false);
    expect(status).toMatchObject({
      enabled: false,
      connected: true,
      lastError: "stop failed",
      queuedSessions: 1,
    });
  });

  it("caches tenant access tokens per Feishu client instance", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          code: 0,
          tenant_access_token: "tenant-token",
          expire: 7200,
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
          },
        },
      ),
    );
    const client = new FeishuClient(
      {
        appId: "app-id",
        appSecret: "app-secret",
        apiBase: "https://open.feishu.test/open-apis",
      },
      fetchImpl as unknown as typeof fetch,
    );

    const first = await client.getTenantAccessToken();
    const second = await client.getTenantAccessToken();

    expect(first.token).toBe("tenant-token");
    expect(second.token).toBe("tenant-token");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("updates runtime status from long-connection callbacks and event handler failures", async () => {
    const runtime = makeFeishuRuntime({
      instanceId: "instance-a",
      config: {
        appId: "app-id",
        appSecret: "app-secret",
        apiBase: "https://open.feishu.test/open-apis",
      },
      longConnectionFactory: ({ onStatusChange }) => ({
        async start() {
          onStatusChange({
            connected: true,
            queuedSessions: 2,
          });
        },
        async stop() {
          onStatusChange({
            connected: false,
            queuedSessions: 0,
          });
        },
      }),
      eventHandler: async (event) => {
        if (event.fail === true) {
          throw new Error("handler failed");
        }
      },
    });

    const started = await runtime.start();
    expect(started).toMatchObject({
      enabled: true,
      connected: true,
      queuedSessions: 2,
    });

    await expect(runtime.dispatchEvent({ fail: true })).rejects.toThrow("handler failed");
    expect(runtime.getStatus()).toMatchObject({
      connected: true,
      lastError: "handler failed",
    });

    const stopped = await runtime.stop();
    expect(stopped).toMatchObject({
      enabled: false,
      connected: false,
      queuedSessions: 0,
    });
  });

  it("normalizes migrated legacy Feishu config keys before starting a runtime", async () => {
    let seenConfig: Record<string, unknown> | null = null;

    const runtime = makeFeishuRuntime({
      instanceId: "instance-a",
      config: {
        feishuAppId: "legacy-app-id",
        feishuAppSecret: "legacy-app-secret",
        feishuApiBase: "https://legacy.feishu.test/open-apis",
      },
      longConnectionFactory: ({ config, onStatusChange }) => {
        seenConfig = config as Record<string, unknown>;
        return {
          async start() {
            onStatusChange({ connected: true });
          },
          async stop() {
            onStatusChange({ connected: false });
          },
        };
      },
    });

    await runtime.start();

    expect(seenConfig).toEqual({
      appId: "legacy-app-id",
      appSecret: "legacy-app-secret",
      apiBase: "https://legacy.feishu.test/open-apis",
    });
  });

  it("returns live runtime status for active instances instead of stale seeded state", async () => {
    const rootDir = await makeTmpDir();
    const repo = await saveInstances(rootDir, [buildInstance({ id: "instance-a", enabled: false })]);
    const liveStatus = {
      enabled: true,
      connected: true,
      lastError: "",
      lastStartAt: "2026-03-22T00:00:00.000Z",
      lastEventAt: null as string | null,
      queuedSessions: 0,
    };

    const manager = makeInstanceRuntimeManager({
      instanceRepository: repo,
      runtimeStateStore: makeRuntimeStateStore(),
      runtimeFactory: () => ({
        async start() {
          return { ...liveStatus };
        },
        async stop() {
          liveStatus.enabled = false;
          liveStatus.connected = false;
          return { ...liveStatus };
        },
        async dispatchEvent() {
          liveStatus.lastEventAt = "2026-03-22T00:00:10.000Z";
        },
        getStatus() {
          return { ...liveStatus };
        },
      }),
    });

    await manager.start("instance-a");
    await manager.dispatchEvent("instance-a", fakeFeishuEvent("hello"));

    expect(manager.getStatus("instance-a")).toMatchObject({
      enabled: true,
      connected: true,
      lastEventAt: "2026-03-22T00:00:10.000Z",
    });
  });

  it("reads live status from an active runtime even when the runtime changes state internally", async () => {
    const rootDir = await makeTmpDir();
    const repo = await saveInstances(rootDir, [buildInstance({ id: "instance-a", enabled: false })]);
    const liveStatus = {
      enabled: true,
      connected: true,
      lastError: "",
      lastStartAt: "2026-03-22T00:00:00.000Z",
      lastEventAt: null as string | null,
      queuedSessions: 0,
    };

    const manager = makeInstanceRuntimeManager({
      instanceRepository: repo,
      runtimeStateStore: makeRuntimeStateStore(),
      runtimeFactory: () => ({
        async start() {
          return { ...liveStatus };
        },
        async stop() {
          liveStatus.enabled = false;
          liveStatus.connected = false;
          return { ...liveStatus };
        },
        async dispatchEvent() {
          return undefined;
        },
        getStatus() {
          return { ...liveStatus };
        },
      }),
    });

    await manager.start("instance-a");
    liveStatus.lastEventAt = "2026-03-22T00:00:20.000Z";
    liveStatus.queuedSessions = 3;

    expect(manager.getStatus("instance-a")).toMatchObject({
      enabled: true,
      connected: true,
      lastEventAt: "2026-03-22T00:00:20.000Z",
      queuedSessions: 3,
    });
  });
});

function makeFakeRuntime({
  instanceId,
  onEvent,
}: {
  instanceId: string;
  onEvent: FeishuEventHandler;
}): FeishuRuntime {
  let connected = false;

  return {
    async start() {
      if (instanceId === "bad") {
        throw new Error("boom");
      }

      connected = true;
      return {
        enabled: true,
        connected,
        lastError: "",
        lastStartAt: new Date().toISOString(),
        lastEventAt: null,
        queuedSessions: 0,
      };
    },

    async stop() {
      connected = false;
      return {
        enabled: false,
        connected,
        lastError: "",
        lastStartAt: null,
        lastEventAt: null,
        queuedSessions: 0,
      };
    },

    async dispatchEvent(event) {
      await onEvent(event);
    },

    getStatus() {
      return {
        enabled: connected,
        connected,
        lastError: "",
        lastStartAt: null,
        lastEventAt: null,
        queuedSessions: 0,
      };
    },
  };
}

function fakeFeishuEvent(text: string) {
  return {
    header: {
      event_id: `event-${text}`,
      event_type: "im.message.receive_v1",
    },
    event: {
      message: {
        message_id: `message-${text}`,
        chat_id: "chat-1",
      },
      content: text,
    },
  };
}
