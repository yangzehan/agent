import crypto from "node:crypto";
import path from "node:path";
import { readJsonFile, writeJsonFile } from "../lib/files";

const MESSAGES_FILE = ".data/messages.json";

export type MessageSource = "feishu" | "web-chat" | "system";
export type MessageRole = "user" | "assistant" | "system";

export type MessageRecord = {
  id: string;
  instanceId: string;
  sessionId: string;
  source: MessageSource;
  role: MessageRole;
  text: string;
  timestamp: string;
  metadata: Record<string, unknown>;
};

export type AppendMessageInput = Omit<MessageRecord, "id">;

type MessageStore = {
  messages: MessageRecord[];
};

export type MessageRepository = {
  append(input: AppendMessageInput): Promise<MessageRecord>;
  appendMany(inputs: AppendMessageInput[]): Promise<MessageRecord[]>;
  listByInstance(instanceId: string): Promise<MessageRecord[]>;
  listBySession(sessionId: string): Promise<MessageRecord[]>;
  listByInstanceAndSource(instanceId: string, source: MessageSource): Promise<MessageRecord[]>;
  deleteBySessionId(sessionId: string): Promise<number>;
  prune(input: { instanceId: string; olderThan: string; sources?: MessageSource[] }): Promise<number>;
};

function nowIso() {
  return new Date().toISOString();
}

function normalizeMessage(input: MessageRecord | AppendMessageInput): MessageRecord {
  return {
    id: "id" in input ? String(input.id) : crypto.randomUUID(),
    instanceId: String(input.instanceId),
    sessionId: String(input.sessionId),
    source: input.source,
    role: input.role,
    text: String(input.text),
    timestamp: String(input.timestamp || nowIso()),
    metadata: { ...(input.metadata || {}) },
  };
}

function cloneMessage(message: MessageRecord): MessageRecord {
  return {
    ...message,
    metadata: { ...message.metadata },
  };
}

export function makeMessageRepository(rootDir: string): MessageRepository {
  const filePath = path.join(rootDir, MESSAGES_FILE);
  let writeQueue: Promise<void> = Promise.resolve();

  async function readStore(): Promise<MessageStore> {
    const raw = await readJsonFile<MessageStore | { messages?: unknown }>(filePath, { messages: [] });
    const messages = Array.isArray(raw.messages) ? raw.messages : [];
    return {
      messages: messages.map((message) => normalizeMessage(message as MessageRecord)),
    };
  }

  async function writeStore(store: MessageStore) {
    await writeJsonFile(filePath, {
      messages: store.messages.map(cloneMessage),
    });
  }

  async function withWriteLock<T>(task: () => Promise<T>) {
    const previous = writeQueue;
    let release: () => void = () => {};
    writeQueue = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;
    try {
      return await task();
    } finally {
      release();
    }
  }

  return {
    async append(input) {
      const [message] = await this.appendMany([input]);
      return message;
    },

    async appendMany(inputs) {
      return withWriteLock(async () => {
        const store = await readStore();
        const nextMessages = inputs.map((input) => normalizeMessage(input));
        store.messages.push(...nextMessages);
        await writeStore(store);
        return nextMessages.map(cloneMessage);
      });
    },

    async listByInstance(instanceId) {
      const store = await readStore();
      return store.messages
        .filter((message) => message.instanceId === instanceId)
        .sort((left, right) => left.timestamp.localeCompare(right.timestamp))
        .map(cloneMessage);
    },

    async listBySession(sessionId) {
      const store = await readStore();
      return store.messages
        .filter((message) => message.sessionId === sessionId)
        .sort((left, right) => left.timestamp.localeCompare(right.timestamp))
        .map(cloneMessage);
    },

    async listByInstanceAndSource(instanceId, source) {
      const store = await readStore();
      return store.messages
        .filter((message) => message.instanceId === instanceId && message.source === source)
        .sort((left, right) => left.timestamp.localeCompare(right.timestamp))
        .map(cloneMessage);
    },

    async deleteBySessionId(sessionId) {
      return withWriteLock(async () => {
        const store = await readStore();
        const nextMessages = store.messages.filter((message) => message.sessionId !== sessionId);
        const deleted = store.messages.length - nextMessages.length;
        await writeStore({ messages: nextMessages });
        return deleted;
      });
    },

    async prune({ instanceId, olderThan, sources }) {
      return withWriteLock(async () => {
        const store = await readStore();
        const sourceFilter = sources ? new Set(sources) : null;
        const nextMessages = store.messages.filter((message) => {
          if (message.instanceId !== instanceId) {
            return true;
          }

          if (sourceFilter && !sourceFilter.has(message.source)) {
            return true;
          }

          return message.timestamp >= olderThan;
        });

        const deleted = store.messages.length - nextMessages.length;
        await writeStore({ messages: nextMessages });
        return deleted;
      });
    },
  };
}
