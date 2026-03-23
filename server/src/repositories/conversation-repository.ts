import crypto from "node:crypto";
import path from "node:path";
import { readJsonFile, writeJsonFile } from "../lib/files";

const SESSIONS_FILE = ".data/sessions.json";

export type ConversationChannel = "feishu" | "web-chat";
export type ConversationChatType = "p2p" | "group" | "web-chat";

export type ConversationSession = {
  id: string;
  instanceId: string;
  channel: ConversationChannel;
  sessionKey: string;
  chatType: ConversationChatType;
  chatId: string;
  userId: string;
  codexThreadId: string | null;
  updatedAt: string;
};

export type UpsertConversationInput = {
  instanceId: string;
  channel: ConversationChannel;
  sessionKey: string;
  chatType: ConversationChatType;
  chatId: string;
  userId: string;
  codexThreadId: string | null;
};

type ConversationStore = {
  sessions: ConversationSession[];
};

export type ConversationRepository = {
  getById(id: string): Promise<ConversationSession | null>;
  getBySessionKey(sessionKey: string): Promise<ConversationSession | null>;
  getLatestByInstanceAndChannel(instanceId: string, channel: ConversationChannel): Promise<ConversationSession | null>;
  listByInstance(instanceId: string): Promise<ConversationSession[]>;
  upsert(input: UpsertConversationInput): Promise<ConversationSession>;
  deleteById(id: string): Promise<boolean>;
  deleteByInstanceAndChannel(instanceId: string, channel: ConversationChannel): Promise<number>;
};

function nowIso() {
  return new Date().toISOString();
}

function cloneSession(session: ConversationSession): ConversationSession {
  return { ...session };
}

export function makeConversationRepository(rootDir: string): ConversationRepository {
  const filePath = path.join(rootDir, SESSIONS_FILE);
  let writeQueue: Promise<void> = Promise.resolve();

  async function readStore(): Promise<ConversationStore> {
    const raw = await readJsonFile<ConversationStore | { sessions?: unknown }>(filePath, { sessions: [] });
    const sessions = Array.isArray(raw.sessions) ? raw.sessions : [];
    return {
      sessions: sessions.map((session) => ({
        id: String((session as ConversationSession).id),
        instanceId: String((session as ConversationSession).instanceId),
        channel: ((session as ConversationSession).channel || "feishu") as ConversationChannel,
        sessionKey: String((session as ConversationSession).sessionKey),
        chatType: ((session as ConversationSession).chatType || "p2p") as ConversationChatType,
        chatId: String((session as ConversationSession).chatId || ""),
        userId: String((session as ConversationSession).userId || ""),
        codexThreadId:
          typeof (session as ConversationSession).codexThreadId === "string"
            ? (session as ConversationSession).codexThreadId
            : null,
        updatedAt: String((session as ConversationSession).updatedAt || nowIso()),
      })),
    };
  }

  async function writeStore(store: ConversationStore) {
    await writeJsonFile(filePath, {
      sessions: store.sessions.map(cloneSession),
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
    async getById(id) {
      const store = await readStore();
      const session = store.sessions.find((item) => item.id === id);
      return session ? cloneSession(session) : null;
    },

    async getBySessionKey(sessionKey) {
      const store = await readStore();
      const session = store.sessions.find((item) => item.sessionKey === sessionKey);
      return session ? cloneSession(session) : null;
    },

    async getLatestByInstanceAndChannel(instanceId, channel) {
      const store = await readStore();
      const session = store.sessions
        .filter((item) => item.instanceId === instanceId && item.channel === channel)
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
      return session ? cloneSession(session) : null;
    },

    async listByInstance(instanceId) {
      const store = await readStore();
      return store.sessions
        .filter((item) => item.instanceId === instanceId)
        .sort((left, right) => left.updatedAt.localeCompare(right.updatedAt))
        .map(cloneSession);
    },

    async upsert(input) {
      return withWriteLock(async () => {
        const store = await readStore();
        const existingIndex = store.sessions.findIndex((session) => session.sessionKey === input.sessionKey);
        const updatedAt = nowIso();
        const next: ConversationSession = {
          id: existingIndex >= 0 ? store.sessions[existingIndex].id : crypto.randomUUID(),
          instanceId: input.instanceId,
          channel: input.channel,
          sessionKey: input.sessionKey,
          chatType: input.chatType,
          chatId: input.chatId,
          userId: input.userId,
          codexThreadId: input.codexThreadId,
          updatedAt,
        };

        if (existingIndex >= 0) {
          store.sessions[existingIndex] = next;
        } else {
          store.sessions.push(next);
        }

        await writeStore(store);
        return cloneSession(next);
      });
    },

    async deleteById(id) {
      return withWriteLock(async () => {
        const store = await readStore();
        const nextSessions = store.sessions.filter((session) => session.id !== id);
        if (nextSessions.length === store.sessions.length) {
          return false;
        }
        await writeStore({ sessions: nextSessions });
        return true;
      });
    },

    async deleteByInstanceAndChannel(instanceId, channel) {
      return withWriteLock(async () => {
        const store = await readStore();
        const nextSessions = store.sessions.filter(
          (session) => !(session.instanceId === instanceId && session.channel === channel),
        );
        const deleted = store.sessions.length - nextSessions.length;
        await writeStore({ sessions: nextSessions });
        return deleted;
      });
    },
  };
}
