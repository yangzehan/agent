// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { makeInstanceRepository } from "../src/repositories/instance-repository";
import type { FeishuRuntimeFactory } from "../src/runtime/instance-runtime-manager";

const tempDirs: string[] = [];

async function makeTmpDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "feishu-routes-test-"));
  tempDirs.push(dir);
  return dir;
}

async function makeTestApp(options: { runtimeFactory?: FeishuRuntimeFactory } = {}) {
  const rootDir = await makeTmpDir();
  const instanceRepository = makeInstanceRepository(rootDir);
  await instanceRepository.saveMany([
    {
      id: "instance-a",
      provider: "feishu",
      name: "Instance A",
      enabled: false,
      retentionDays: 4,
      config: {
        appId: "app-id",
        appSecret: "app-secret",
        apiBase: "https://open.feishu.test/open-apis",
        bin: process.execPath,
        workdir: rootDir,
      },
    },
  ]);

  const runtimeFactory: FeishuRuntimeFactory =
    options.runtimeFactory ??
    (({ onEvent }) => {
      let connected = false;
      let lastStartAt: string | null = null;

      return {
        async start() {
          connected = true;
          lastStartAt = new Date().toISOString();
          return {
            enabled: true,
            connected,
            lastError: "",
            lastStartAt,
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
            lastStartAt,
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
            lastStartAt,
            lastEventAt: null,
            queuedSessions: 0,
          };
        },
      };
    });

  const app = buildApp({
    rootDir,
    autoStartRuntimes: false,
    runtimeFactory,
    runTurnWithRetry: async ({ prompt, threadId, onEvent }) => {
      const activeThreadId = threadId || "thread-instance-a";
      await onEvent?.({
        type: "thread.started",
        thread_id: activeThreadId,
      });
      await onEvent?.({
        type: "item.completed",
        item: {
          type: "agent_message",
          text: `assistant:${prompt}`,
        },
      });
      return {
        threadId: activeThreadId,
      };
    },
    feishuFetch: async () =>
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
  });

  return { app, rootDir, instanceRepository };
}

describe("feishu routes", () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it("starts a Feishu instance and returns updated runtime state", async () => {
    const { app, instanceRepository } = await makeTestApp();

    const response = await app.inject({
      method: "POST",
      url: "/api/providers/feishu/instances/instance-a/start",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().runtime.enabled).toBe(true);
    expect((await instanceRepository.getById("instance-a"))?.enabled).toBe(true);

    await app.close();
  });

  it("duplicates config only and stops a running instance before delete", async () => {
    const { app, instanceRepository } = await makeTestApp();

    await app.inject({ method: "POST", url: "/api/providers/feishu/instances/instance-a/start" });
    const duplicate = await app.inject({ method: "POST", url: "/api/providers/feishu/instances/instance-a/duplicate" });
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json().instance.name).toBe("Instance A (Copy)");

    const remove = await app.inject({ method: "DELETE", url: "/api/providers/feishu/instances/instance-a" });
    expect(remove.statusCode).toBe(200);
    expect(remove.json().runtimeStopped).toBe(true);
    expect(await instanceRepository.getById("instance-a")).toBeNull();

    await app.close();
  });

  it("runs checks and includes the current runtime status when already started", async () => {
    const { app } = await makeTestApp();
    await app.inject({ method: "POST", url: "/api/providers/feishu/instances/instance-a/start" });

    const response = await app.inject({
      method: "POST",
      url: "/api/providers/feishu/instances/instance-a/check",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().checks.codex.ok).toBe(true);
    expect(response.json().checks.feishu.ok).toBe(true);
    expect(response.json().checks.runtime.connected).toBe(true);

    await app.close();
  });

  it("runs instance web chat and restores the transcript through the api", async () => {
    const { app } = await makeTestApp();

    const send = await app.inject({
      method: "POST",
      url: "/api/providers/feishu/instances/instance-a/chat",
      payload: {
        prompt: "hello",
      },
    });

    expect(send.statusCode).toBe(200);
    expect(send.json().messages).toHaveLength(2);

    const restore = await app.inject({
      method: "GET",
      url: "/api/providers/feishu/instances/instance-a/chat",
    });

    expect(restore.statusCode).toBe(200);
    expect(restore.json().messages.map((message: { text: string }) => message.text)).toEqual([
      "hello",
      "assistant:hello",
    ]);

    await app.close();
  });

  it("lists local Codex sessions through the api", async () => {
    const previousHome = process.env.HOME;
    const { app, rootDir } = await makeTestApp();
    const sessionsDir = path.join(rootDir, ".codex", "sessions", "2026", "03", "22");
    await fs.mkdir(sessionsDir, { recursive: true });
    await fs.writeFile(
      path.join(sessionsDir, "session-a.jsonl"),
      [
        JSON.stringify({
          type: "session_meta",
          payload: {
            id: "session-a",
            timestamp: "2026-03-22T10:00:00.000Z",
            title: "Pinned debugging session",
          },
        }),
        JSON.stringify({
          type: "event_msg",
          payload: {
            type: "agent_message",
            message: "Investigated the failing bindings route.",
          },
        }),
      ].join("\n"),
    );
    process.env.HOME = rootDir;

    const response = await app.inject({
      method: "GET",
      url: "/api/codex/sessions",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ok: true,
      sessions: [
        {
          id: "session-a",
          title: "Pinned debugging session",
          summary: "Investigated the failing bindings route.",
          label: "Investigated the failing bindings route.",
          updatedAt: "2026-03-22T10:00:00.000Z",
          source: "local",
        },
      ],
    });

    process.env.HOME = previousHome;
    await app.close();
  });

  it("returns a structured error payload when Codex session discovery fails", async () => {
    const previousHome = process.env.HOME;
    const { app, rootDir } = await makeTestApp();
    await fs.writeFile(path.join(rootDir, ".codex"), "not-a-directory");
    process.env.HOME = rootDir;

    const response = await app.inject({
      method: "GET",
      url: "/api/codex/sessions",
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      ok: false,
      error: {
        code: "SESSION_DISCOVERY_FAILED",
        message: expect.stringContaining("not a directory"),
      },
      sessions: [],
    });

    process.env.HOME = previousHome;
    await app.close();
  });

  it("gets and updates Feishu instance bindings, rejecting unknown session ids", async () => {
    const previousHome = process.env.HOME;
    const { app, rootDir } = await makeTestApp();
    const sessionsDir = path.join(rootDir, ".codex", "sessions", "2026", "03", "22");
    await fs.mkdir(sessionsDir, { recursive: true });
    await fs.writeFile(
      path.join(sessionsDir, "session-a.jsonl"),
      JSON.stringify({
        type: "session_meta",
        payload: {
          id: "session-a",
          timestamp: "2026-03-22T11:00:00.000Z",
          title: "Known session",
        },
      }),
    );
    process.env.HOME = rootDir;

    const getInitial = await app.inject({
      method: "GET",
      url: "/api/providers/feishu/instances/instance-a/bindings",
    });
    expect(getInitial.statusCode).toBe(200);
    expect(getInitial.json().bindings).toEqual({
      codexSessionId: null,
      codexSessionLabel: null,
      bindingUpdatedAt: null,
      bindingSource: null,
    });

    const rejectUnknown = await app.inject({
      method: "PATCH",
      url: "/api/providers/feishu/instances/instance-a/bindings",
      payload: {
        codexSessionId: "missing-session",
      },
    });
    expect(rejectUnknown.statusCode).toBe(400);
    expect(rejectUnknown.json()).toEqual({
      ok: false,
      error: "Validation failed.",
      validation: {
        fieldErrors: {
          codexSessionId: ["Unknown Codex session id: missing-session"],
        },
        formErrors: [],
      },
    });

    const bindKnown = await app.inject({
      method: "PATCH",
      url: "/api/providers/feishu/instances/instance-a/bindings",
      payload: {
        codexSessionId: "session-a",
      },
    });
    expect(bindKnown.statusCode).toBe(200);
    expect(bindKnown.json().instance.bindings).toMatchObject({
      codexSessionId: "session-a",
      codexSessionLabel: "Known session",
      bindingSource: "manual",
    });

    const clearBinding = await app.inject({
      method: "PATCH",
      url: "/api/providers/feishu/instances/instance-a/bindings",
      payload: {
        codexSessionId: null,
      },
    });
    expect(clearBinding.statusCode).toBe(200);
    expect(clearBinding.json().instance.bindings).toEqual({
      codexSessionId: null,
      codexSessionLabel: null,
      bindingUpdatedAt: null,
      bindingSource: null,
    });

    process.env.HOME = previousHome;
    await app.close();
  });

  it("supports deleting instance web chat while keeping reset compatibility", async () => {
    const { app } = await makeTestApp();

    await app.inject({
      method: "POST",
      url: "/api/providers/feishu/instances/instance-a/chat",
      payload: {
        prompt: "hello",
      },
    });

    const remove = await app.inject({
      method: "DELETE",
      url: "/api/providers/feishu/instances/instance-a/chat",
    });
    expect(remove.statusCode).toBe(200);
    expect(remove.json()).toEqual({ ok: true });

    const restore = await app.inject({
      method: "GET",
      url: "/api/providers/feishu/instances/instance-a/chat",
    });
    expect(restore.statusCode).toBe(200);
    expect(restore.json()).toEqual({
      session: null,
      messages: [],
    });

    const reset = await app.inject({
      method: "POST",
      url: "/api/providers/feishu/instances/instance-a/chat/reset",
    });
    expect(reset.statusCode).toBe(200);
    expect(reset.json()).toEqual({ ok: true });

    await app.close();
  });

  it("returns structured validation errors for invalid instance form payloads", async () => {
    const { app } = await makeTestApp();

    const response = await app.inject({
      method: "POST",
      url: "/api/providers/feishu/instances",
      payload: {
        name: "",
        retentionDays: 0,
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().validation.fieldErrors.name).toEqual(["Name is required."]);
    expect(response.json().validation.fieldErrors.retentionDays).toEqual(["Retention days must be positive."]);

    await app.close();
  });

  it("restarts an enabled instance with updated config on patch", async () => {
    const seenAppIds: string[] = [];
    const runtimeFactory: FeishuRuntimeFactory = ({ instance, onEvent }) => {
      seenAppIds.push(String(instance.config.appId));
      let connected = false;

      return {
        async start() {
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
            lastStartAt: new Date().toISOString(),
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
    };
    const { app } = await makeTestApp({ runtimeFactory });

    await app.inject({ method: "POST", url: "/api/providers/feishu/instances/instance-a/start" });
    const response = await app.inject({
      method: "PATCH",
      url: "/api/providers/feishu/instances/instance-a",
      payload: {
        config: {
          appId: "updated-app-id",
          appSecret: "app-secret",
          apiBase: "https://open.feishu.test/open-apis",
          bin: process.execPath,
          workdir: process.cwd(),
        },
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().instance.config.appId).toBe("updated-app-id");
    expect(response.json().runtime.enabled).toBe(true);
    expect(seenAppIds).toEqual(["app-id", "updated-app-id"]);

    await app.close();
  });
});
