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
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "app-feishu-bridge-test-"));
  tempDirs.push(dir);
  return dir;
}

function fakeEvent(text: string) {
  return {
    sender: {
      sender_id: {
        open_id: "ou_user_1",
      },
    },
    message: {
      message_id: `msg-${text}`,
      chat_id: "oc_chat_1",
      chat_type: "p2p",
      message_type: "text",
      content: JSON.stringify({ text }),
    },
  };
}

describe("app feishu bridge", () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it("wires Feishu event handling through chat execution and message reply sending", async () => {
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
          bin: "codex",
          workdir: rootDir,
        },
      },
    ]);

    let dispatchEvent: ((event: Record<string, unknown>) => Promise<void>) | null = null;
    const outgoingTexts: string[] = [];

    const runtimeFactory: FeishuRuntimeFactory = ({ onEvent }) => ({
      async start() {
        dispatchEvent = async (event) => {
          await onEvent(event);
        };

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
          connected: false,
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
          enabled: true,
          connected: true,
          lastError: "",
          lastStartAt: new Date().toISOString(),
          lastEventAt: null,
          queuedSessions: 0,
        };
      },
    });

    const app = buildApp({
      rootDir,
      autoStartRuntimes: false,
      clientMode: "none",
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
      feishuFetch: async (input, init) => {
        const url = String(input);
        if (url.includes("/auth/v3/tenant_access_token/internal")) {
          return new Response(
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
          );
        }

        if (url.includes("/im/v1/messages")) {
          const body = JSON.parse(String(init?.body || "{}")) as { content?: string };
          outgoingTexts.push(String(JSON.parse(String(body.content || "{}")).text || ""));
          return new Response(
            JSON.stringify({
              code: 0,
              data: {},
            }),
            {
              status: 200,
              headers: {
                "Content-Type": "application/json",
              },
            },
          );
        }

        throw new Error(`unexpected Feishu fetch: ${url}`);
      },
    });

    await app.ready();
    const startResponse = await app.inject({
      method: "POST",
      url: "/api/providers/feishu/instances/instance-a/start",
    });
    expect(startResponse.statusCode).toBe(200);

    if (!dispatchEvent) {
      throw new Error("dispatchEvent missing");
    }
    await (dispatchEvent as (event: Record<string, unknown>) => Promise<void>)({
      header: {
        event_type: "im.message.receive_v1",
      },
      event: fakeEvent("hello"),
    });

    expect(outgoingTexts).toEqual(["assistant:hello"]);

    const historyResponse = await app.inject({
      method: "GET",
      url: "/api/providers/feishu/instances/instance-a/history",
    });
    expect(historyResponse.statusCode).toBe(200);
    expect(historyResponse.json().history.map((item: { text: string }) => item.text)).toEqual([
      "assistant:hello",
      "hello",
    ]);

    await app.close();
  });
});
