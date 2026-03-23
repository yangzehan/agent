// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { makeInstanceRepository } from "../src/repositories/instance-repository";
import { makeConversationRepository } from "../src/repositories/conversation-repository";
import { makeMessageRepository } from "../src/repositories/message-repository";
import { makeChatService } from "../src/services/chat-service";

const tempDirs: string[] = [];

async function makeTmpDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "chat-service-test-"));
  tempDirs.push(dir);
  return dir;
}

describe("chat service", () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it("reuses web chat thread ids per instance and keeps instances isolated", async () => {
    const rootDir = await makeTmpDir();
    const instanceRepository = makeInstanceRepository(rootDir);
    await instanceRepository.saveMany([
      {
        id: "a",
        provider: "feishu",
        name: "A",
        enabled: true,
        retentionDays: 4,
        config: { bin: "codex", workdir: rootDir },
      },
      {
        id: "b",
        provider: "feishu",
        name: "B",
        enabled: true,
        retentionDays: 4,
        config: { bin: "codex", workdir: rootDir },
      },
    ]);

    const service = makeChatService({
      instanceRepository,
      conversationRepository: makeConversationRepository(rootDir),
      messageRepository: makeMessageRepository(rootDir),
      runTurnWithRetry: (() => {
        let nextThreadIndex = 0;
        const newThreadIds = ["thread-a", "thread-b"];
        return async ({ prompt, threadId, onEvent }) => {
          const activeThreadId = threadId || newThreadIds[nextThreadIndex++] || `thread-${nextThreadIndex}`;
          await onEvent?.({
            type: "thread.started",
            thread_id: activeThreadId,
          });
          await onEvent?.({
            type: "item.completed",
            item: {
              type: "agent_message",
              text: `reply:${prompt}`,
            },
          });

          return {
            threadId: activeThreadId,
          };
        };
      })(),
    });

    const first = await service.runWebChat({ instanceId: "a", prompt: "hi" });
    const second = await service.runWebChat({ instanceId: "a", prompt: "again" });
    const third = await service.runWebChat({ instanceId: "b", prompt: "hi" });

    expect(second.threadId).toBe(first.threadId);
    expect(third.threadId).not.toBe(first.threadId);
  });

  it("restores the latest instance-scoped web chat transcript after refresh", async () => {
    const rootDir = await makeTmpDir();
    const instanceRepository = makeInstanceRepository(rootDir);
    await instanceRepository.saveMany([
      {
        id: "instance-a",
        provider: "feishu",
        name: "A",
        enabled: true,
        retentionDays: 4,
        config: { bin: "codex", workdir: rootDir },
      },
    ]);

    const service = makeChatService({
      instanceRepository,
      conversationRepository: makeConversationRepository(rootDir),
      messageRepository: makeMessageRepository(rootDir),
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
        return { threadId: activeThreadId };
      },
    });

    await service.runWebChat({ instanceId: "instance-a", prompt: "hello" });
    await service.runWebChat({ instanceId: "instance-a", prompt: "again" });

    const restored = await service.getWebChat("instance-a");
    expect(restored.session?.instanceId).toBe("instance-a");
    expect(restored.session?.codexThreadId).toBe("thread-instance-a");
    expect(restored.messages.map((message) => `${message.role}:${message.text}`)).toEqual([
      "user:hello",
      "assistant:assistant:hello",
      "user:again",
      "assistant:assistant:again",
    ]);
  });

  it("uses instance-prefixed Feishu session keys for p2p and group chats", async () => {
    const rootDir = await makeTmpDir();
    const instanceRepository = makeInstanceRepository(rootDir);
    const conversationRepository = makeConversationRepository(rootDir);
    await instanceRepository.saveMany([
      {
        id: "instance-a",
        provider: "feishu",
        name: "A",
        enabled: true,
        retentionDays: 4,
        config: { bin: "codex", workdir: rootDir },
      },
    ]);

    const service = makeChatService({
      instanceRepository,
      conversationRepository,
      messageRepository: makeMessageRepository(rootDir),
      runTurnWithRetry: async ({ threadId }) => ({
        threadId: threadId || "thread-a",
      }),
    });

    await service.runFeishuChat({
      instanceId: "instance-a",
      prompt: "p2p prompt",
      chatType: "p2p",
      chatId: "chat-p2p",
      userId: "",
    });
    await service.runFeishuChat({
      instanceId: "instance-a",
      prompt: "group prompt",
      chatType: "group",
      chatId: "chat-group",
      userId: "user-1",
    });

    const sessions = await conversationRepository.listByInstance("instance-a");
    expect(sessions.map((session) => session.sessionKey).sort()).toEqual([
      "instance-a:group:chat-group:user-1",
      "instance-a:p2p:chat-p2p",
    ]);
  });

  it("rejects group Feishu chats without a sender user id", async () => {
    const rootDir = await makeTmpDir();
    const instanceRepository = makeInstanceRepository(rootDir);
    await instanceRepository.saveMany([
      {
        id: "instance-a",
        provider: "feishu",
        name: "A",
        enabled: true,
        retentionDays: 4,
        config: { bin: "codex", workdir: rootDir },
      },
    ]);

    const service = makeChatService({
      instanceRepository,
      conversationRepository: makeConversationRepository(rootDir),
      messageRepository: makeMessageRepository(rootDir),
      runTurnWithRetry: async () => ({
        threadId: "thread-a",
      }),
    });

    await expect(
      service.runFeishuChat({
        instanceId: "instance-a",
        prompt: "group prompt",
        chatType: "group",
        chatId: "chat-group",
        userId: "",
      }),
    ).rejects.toThrow("Group Feishu chats require a sender userId.");
  });

  it("prefers a bound Codex session id for web chat and persists it on the instance", async () => {
    const rootDir = await makeTmpDir();
    const instanceRepository = makeInstanceRepository(rootDir);
    await instanceRepository.saveMany([
      {
        id: "instance-a",
        provider: "feishu",
        name: "A",
        enabled: true,
        retentionDays: 4,
        config: { bin: "codex", workdir: rootDir },
        bindings: {
          codexSessionId: "bound-session",
          codexSessionLabel: "Pinned session",
          bindingUpdatedAt: "2026-03-22T00:00:00.000Z",
          bindingSource: "manual",
        },
      },
    ]);

    const threadIdsSeen: Array<string | null | undefined> = [];
    const service = makeChatService({
      instanceRepository,
      conversationRepository: makeConversationRepository(rootDir),
      messageRepository: makeMessageRepository(rootDir),
      runTurnWithRetry: async ({ threadId, onEvent }) => {
        threadIdsSeen.push(threadId);
        await onEvent?.({
          type: "item.completed",
          item: {
            type: "agent_message",
            text: "assistant:bound",
          },
        });
        return { threadId: threadId || "unexpected-new-thread" };
      },
    });

    const result = await service.runWebChat({ instanceId: "instance-a", prompt: "hello" });

    expect(threadIdsSeen).toEqual(["bound-session"]);
    expect(result.threadId).toBe("bound-session");
    expect((await instanceRepository.getById("instance-a"))?.bindings).toEqual({
      codexSessionId: "bound-session",
      codexSessionLabel: "Pinned session",
      bindingUpdatedAt: "2026-03-22T00:00:00.000Z",
      bindingSource: "manual",
    });
  });

  it("auto-binds the first successful web chat thread id when no binding exists", async () => {
    const rootDir = await makeTmpDir();
    const instanceRepository = makeInstanceRepository(rootDir);
    await instanceRepository.saveMany([
      {
        id: "instance-a",
        provider: "feishu",
        name: "A",
        enabled: true,
        retentionDays: 4,
        config: { bin: "codex", workdir: rootDir },
      },
    ]);

    const service = makeChatService({
      instanceRepository,
      conversationRepository: makeConversationRepository(rootDir),
      messageRepository: makeMessageRepository(rootDir),
      runTurnWithRetry: async ({ threadId, onEvent }) => {
        const activeThreadId = threadId || "auto-thread-web";
        await onEvent?.({
          type: "thread.started",
          thread_id: activeThreadId,
        });
        await onEvent?.({
          type: "item.completed",
          item: {
            type: "agent_message",
            text: "assistant:auto",
          },
        });
        return { threadId: activeThreadId };
      },
    });

    const result = await service.runWebChat({ instanceId: "instance-a", prompt: "hello" });
    const updated = await instanceRepository.getById("instance-a");

    expect(result.threadId).toBe("auto-thread-web");
    expect(updated?.bindings.codexSessionId).toBe("auto-thread-web");
    expect(updated?.bindings.bindingSource).toBe("auto");
    expect(updated?.bindings.bindingUpdatedAt).toEqual(expect.any(String));
  });

  it("uses an auto-bound session id for subsequent Feishu turns", async () => {
    const rootDir = await makeTmpDir();
    const instanceRepository = makeInstanceRepository(rootDir);
    await instanceRepository.saveMany([
      {
        id: "instance-a",
        provider: "feishu",
        name: "A",
        enabled: true,
        retentionDays: 4,
        config: { bin: "codex", workdir: rootDir },
      },
    ]);

    const threadIdsSeen: Array<string | null | undefined> = [];
    const service = makeChatService({
      instanceRepository,
      conversationRepository: makeConversationRepository(rootDir),
      messageRepository: makeMessageRepository(rootDir),
      runTurnWithRetry: async ({ threadId, onEvent }) => {
        threadIdsSeen.push(threadId);
        const activeThreadId = threadId || "auto-thread-feishu";
        await onEvent?.({
          type: "thread.started",
          thread_id: activeThreadId,
        });
        await onEvent?.({
          type: "item.completed",
          item: {
            type: "agent_message",
            text: "assistant:feishu",
          },
        });
        return { threadId: activeThreadId };
      },
    });

    await service.runWebChat({ instanceId: "instance-a", prompt: "seed binding" });
    await service.runFeishuChat({
      instanceId: "instance-a",
      prompt: "group prompt",
      chatType: "group",
      chatId: "chat-group",
      userId: "user-1",
    });

    expect(threadIdsSeen).toEqual([null, "auto-thread-feishu"]);
  });

  it("keeps an auto-created binding after resetting web chat history", async () => {
    const rootDir = await makeTmpDir();
    const instanceRepository = makeInstanceRepository(rootDir);
    await instanceRepository.saveMany([
      {
        id: "instance-a",
        provider: "feishu",
        name: "A",
        enabled: true,
        retentionDays: 4,
        config: { bin: "codex", workdir: rootDir },
      },
    ]);

    const service = makeChatService({
      instanceRepository,
      conversationRepository: makeConversationRepository(rootDir),
      messageRepository: makeMessageRepository(rootDir),
      runTurnWithRetry: async ({ threadId, onEvent }) => {
        const activeThreadId = threadId || "auto-thread-web";
        await onEvent?.({
          type: "thread.started",
          thread_id: activeThreadId,
        });
        await onEvent?.({
          type: "item.completed",
          item: {
            type: "agent_message",
            text: "assistant:auto",
          },
        });
        return { threadId: activeThreadId };
      },
    });

    await service.runWebChat({ instanceId: "instance-a", prompt: "hello" });
    await service.resetWebChat("instance-a");

    expect((await instanceRepository.getById("instance-a"))?.bindings).toMatchObject({
      codexSessionId: "auto-thread-web",
      bindingSource: "auto",
    });
  });
});
