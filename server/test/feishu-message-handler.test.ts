// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeInstanceRepository } from "../src/repositories/instance-repository";
import { makeConversationRepository } from "../src/repositories/conversation-repository";
import { makeMessageRepository } from "../src/repositories/message-repository";
import { makeChatService } from "../src/services/chat-service";
import { makeFeishuMessageEventHandler } from "../src/providers/feishu/feishu-message-handler";

const tempDirs: string[] = [];

async function makeTmpDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "feishu-message-handler-test-"));
  tempDirs.push(dir);
  return dir;
}

function fakeMessageEvent(input: {
  eventId?: string;
  messageId: string;
  chatId?: string;
  chatType?: "p2p" | "group";
  text: string;
  userId?: string;
  mentions?: Array<{
    key: string;
    name?: string;
    id?: {
      open_id?: string;
    };
  }>;
}) {
  return {
    header: {
      event_id: input.eventId ?? `event-${input.messageId}`,
      event_type: "im.message.receive_v1",
    },
    event: {
      sender: {
        sender_id: {
          open_id: input.userId ?? "ou_user_1",
        },
      },
      message: {
        message_id: input.messageId,
        chat_id: input.chatId ?? "oc_chat_1",
        chat_type: input.chatType ?? "p2p",
        message_type: "text",
        content: JSON.stringify({ text: input.text }),
        mentions: input.mentions ?? [],
      },
    },
  };
}

describe("feishu message handler", () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it("runs Feishu chat turns and sends assistant replies back to the same chat", async () => {
    const rootDir = await makeTmpDir();
    const instanceRepository = makeInstanceRepository(rootDir);
    await instanceRepository.saveMany([
      {
        id: "instance-a",
        provider: "feishu",
        name: "Instance A",
        enabled: true,
        retentionDays: 4,
        config: {
          bin: "codex",
          workdir: rootDir,
        },
      },
    ]);

    const messageRepository = makeMessageRepository(rootDir);
    const chatService = makeChatService({
      instanceRepository,
      conversationRepository: makeConversationRepository(rootDir),
      messageRepository,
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
    });
    const sendTextMessage = vi.fn(async () => undefined);

    const handler = makeFeishuMessageEventHandler({
      instanceId: "instance-a",
      chatService,
      messageRepository,
      replySender: {
        sendTextMessage,
      },
      logger: {
        info() {},
        warn() {},
        error() {},
        debug() {},
      },
    });

    await handler(fakeMessageEvent({ messageId: "msg-1", text: "hello" }));

    expect(sendTextMessage).toHaveBeenCalledTimes(1);
    expect(sendTextMessage).toHaveBeenCalledWith({
      chatId: "oc_chat_1",
      text: "assistant:hello",
      replyToMessageId: "msg-1",
    });

    const stored = await messageRepository.listByInstanceAndSource("instance-a", "feishu");
    expect(stored.map((message) => `${message.role}:${message.text}`)).toEqual([
      "user:hello",
      "assistant:assistant:hello",
    ]);
    expect(stored[0].metadata.externalMessageId).toBe("msg-1");
  });

  it("ignores duplicate Feishu message ids so the bot does not reply twice", async () => {
    const rootDir = await makeTmpDir();
    const instanceRepository = makeInstanceRepository(rootDir);
    await instanceRepository.saveMany([
      {
        id: "instance-a",
        provider: "feishu",
        name: "Instance A",
        enabled: true,
        retentionDays: 4,
        config: {
          bin: "codex",
          workdir: rootDir,
        },
      },
    ]);

    const messageRepository = makeMessageRepository(rootDir);
    const chatService = makeChatService({
      instanceRepository,
      conversationRepository: makeConversationRepository(rootDir),
      messageRepository,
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
    });
    const sendTextMessage = vi.fn(async () => undefined);

    const handler = makeFeishuMessageEventHandler({
      instanceId: "instance-a",
      chatService,
      messageRepository,
      replySender: {
        sendTextMessage,
      },
      logger: {
        info() {},
        warn() {},
        error() {},
        debug() {},
      },
    });

    await handler(fakeMessageEvent({ messageId: "msg-1", text: "hello" }));
    await handler(fakeMessageEvent({ messageId: "msg-1", text: "hello again" }));

    expect(sendTextMessage).toHaveBeenCalledTimes(1);
    const stored = await messageRepository.listByInstanceAndSource("instance-a", "feishu");
    expect(stored).toHaveLength(2);
  });

  it("removes Feishu mention placeholders from the prompt before sending it to Codex", async () => {
    const rootDir = await makeTmpDir();
    const instanceRepository = makeInstanceRepository(rootDir);
    await instanceRepository.saveMany([
      {
        id: "instance-a",
        provider: "feishu",
        name: "Instance A",
        enabled: true,
        retentionDays: 4,
        config: {
          bin: "codex",
          workdir: rootDir,
        },
      },
    ]);

    const messageRepository = makeMessageRepository(rootDir);
    const prompts: string[] = [];
    const chatService = makeChatService({
      instanceRepository,
      conversationRepository: makeConversationRepository(rootDir),
      messageRepository,
      runTurnWithRetry: async ({ prompt, threadId, onEvent }) => {
        prompts.push(prompt);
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
    });
    const sendTextMessage = vi.fn(async () => undefined);

    const handler = makeFeishuMessageEventHandler({
      instanceId: "instance-a",
      chatService,
      messageRepository,
      replySender: {
        sendTextMessage,
      },
      logger: {
        info() {},
        warn() {},
        error() {},
        debug() {},
      },
    });

    await handler(
      fakeMessageEvent({
        messageId: "msg-mention",
        chatType: "group",
        text: "@_user_1 hello",
        mentions: [
          {
            key: "@_user_1",
            name: "111",
            id: {
              open_id: "ou_bot_1",
            },
          },
        ],
      }),
    );

    expect(prompts).toEqual(["hello"]);
    const stored = await messageRepository.listByInstanceAndSource("instance-a", "feishu");
    expect(stored.map((message) => `${message.role}:${message.text}`)).toEqual([
      "user:hello",
      "assistant:assistant:hello",
    ]);
  });
});
