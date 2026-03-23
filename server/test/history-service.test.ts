// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { makeInstanceRepository } from "../src/repositories/instance-repository";
import { makeConversationRepository } from "../src/repositories/conversation-repository";
import { makeMessageRepository } from "../src/repositories/message-repository";
import { makeHistoryService } from "../src/services/history-service";

const tempDirs: string[] = [];

async function makeTmpDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "history-service-test-"));
  tempDirs.push(dir);
  return dir;
}

describe("history service", () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it("returns only the last 4 days of bridge-managed Feishu history", async () => {
    const rootDir = await makeTmpDir();
    const instanceRepository = makeInstanceRepository(rootDir);
    const conversationRepository = makeConversationRepository(rootDir);
    const messageRepository = makeMessageRepository(rootDir);
    const now = new Date("2026-03-21T12:00:00.000Z");

    await instanceRepository.saveMany([
      {
        id: "instance-a",
        provider: "feishu",
        name: "A",
        enabled: true,
        retentionDays: 4,
      },
    ]);

    const session = await conversationRepository.upsert({
      instanceId: "instance-a",
      channel: "feishu",
      sessionKey: "instance-a:p2p:chat-1",
      chatType: "p2p",
      chatId: "chat-1",
      userId: "",
      codexThreadId: "thread-a",
    });

    await messageRepository.appendMany([
      {
        instanceId: "instance-a",
        sessionId: session.id,
        source: "feishu",
        role: "user",
        text: "old prompt",
        timestamp: "2026-03-15T11:59:59.000Z",
        metadata: { kind: "prompt" },
      },
      {
        instanceId: "instance-a",
        sessionId: session.id,
        source: "feishu",
        role: "assistant",
        text: "recent reply",
        timestamp: "2026-03-20T12:00:00.000Z",
        metadata: { kind: "reply" },
      },
      {
        instanceId: "instance-a",
        sessionId: session.id,
        source: "web-chat",
        role: "assistant",
        text: "web reply",
        timestamp: "2026-03-20T12:00:00.000Z",
        metadata: {},
      },
    ]);

    const service = makeHistoryService({
      instanceRepository,
      conversationRepository,
      messageRepository,
      now: () => now,
    });

    const history = await service.getFeishuHistory("instance-a");
    expect(history.every((item) => item.ageDays <= 4)).toBe(true);
    expect(history.map((item) => item.text)).toEqual(["recent reply"]);

    const remaining = await messageRepository.listByInstance("instance-a");
    expect(remaining.some((message) => message.text === "old prompt")).toBe(false);
    expect(remaining.some((message) => message.text === "web reply")).toBe(true);
  });
});
