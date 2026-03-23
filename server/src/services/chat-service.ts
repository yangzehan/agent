import type { InstanceRepository, ProviderInstance } from "../repositories/instance-repository";
import type {
  ConversationRepository,
  ConversationSession,
  ConversationChatType,
} from "../repositories/conversation-repository";
import type { MessageRecord, MessageRepository } from "../repositories/message-repository";
import {
  runCodexTurnWithRetry,
  type CodexEvent,
  type CodexExecutionConfig,
  type CodexTurnRunner,
} from "../lib/codex";
import { type LoggerLike, withLogContext } from "../lib/logger";

const DAY_MS = 24 * 60 * 60 * 1000;

type RunWebChatInput = {
  instanceId: string;
  prompt: string;
};

type RunFeishuChatInput = {
  instanceId: string;
  prompt: string;
  chatType: Extract<ConversationChatType, "p2p" | "group">;
  chatId: string;
  userId: string;
  metadata?: Record<string, unknown>;
};

export type ChatService = {
  runWebChat(input: RunWebChatInput): Promise<{
    sessionId: string;
    threadId: string | null;
    messages: MessageRecord[];
  }>;
  getWebChat(instanceId: string): Promise<{
    session: ConversationSession | null;
    messages: MessageRecord[];
  }>;
  resetWebChat(instanceId: string): Promise<void>;
  runFeishuChat(input: RunFeishuChatInput): Promise<{
    sessionId: string;
    threadId: string | null;
    replies: MessageRecord[];
  }>;
};

type MakeChatServiceOptions = {
  instanceRepository: InstanceRepository;
  conversationRepository: ConversationRepository;
  messageRepository: MessageRepository;
  runTurnWithRetry?: CodexTurnRunner;
  now?: () => Date;
  logger?: LoggerLike;
};

function parseBoolean(value: unknown, fallback = false) {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
  }

  return fallback;
}

function parseArgList(value: unknown): string[] {
  if (!value) {
    return [];
  }

  if (Array.isArray(value)) {
    return value.map((part) => String(part)).filter(Boolean);
  }

  const matches = String(value).match(/"[^"]*"|'[^']*'|\S+/g) || [];
  return matches.map((part) => part.replace(/^['"]|['"]$/g, ""));
}

function buildPrompt(config: CodexExecutionConfig, prompt: string) {
  return config.promptPrefix ? `${config.promptPrefix}\n\n${prompt}` : prompt;
}

function buildWebChatSessionKey(instanceId: string) {
  return `${instanceId}:web-chat`;
}

function buildFeishuSessionKey({
  instanceId,
  chatType,
  chatId,
  userId,
}: {
  instanceId: string;
  chatType: "p2p" | "group";
  chatId: string;
  userId: string;
}) {
  if (chatType === "p2p") {
    return `${instanceId}:p2p:${chatId}`;
  }

  if (!userId.trim()) {
    throw new Error("Group Feishu chats require a sender userId.");
  }

  return `${instanceId}:group:${chatId}:${userId}`;
}

function normalizeCodexConfig(instance: ProviderInstance): CodexExecutionConfig {
  const config = instance.config;
  const bin =
    (typeof config.bin === "string" ? config.bin : undefined) ||
    (typeof config.codexBin === "string" ? config.codexBin : undefined) ||
    "codex";
  const workdir =
    (typeof config.workdir === "string" ? config.workdir : undefined) ||
    (typeof config.codexWorkdir === "string" ? config.codexWorkdir : undefined) ||
    process.cwd();

  return {
    bin,
    workdir,
    model:
      (typeof config.model === "string" ? config.model : undefined) ||
      (typeof config.codexModel === "string" ? config.codexModel : undefined),
    sandbox:
      (typeof config.sandbox === "string" ? config.sandbox : undefined) ||
      (typeof config.codexSandbox === "string" ? config.codexSandbox : undefined) ||
      "workspace-write",
    approvalPolicy:
      (typeof config.approvalPolicy === "string" ? config.approvalPolicy : undefined) ||
      (typeof config.codexApprovalPolicy === "string" ? config.codexApprovalPolicy : undefined) ||
      "never",
    skipGitCheck: parseBoolean(config.skipGitCheck ?? config.codexSkipGitCheck, true),
    extraArgs: parseArgList(config.extraArgs ?? config.codexExtraArgs ?? config.codexExtraArgsText),
    promptPrefix:
      (typeof config.promptPrefix === "string" ? config.promptPrefix : undefined) ||
      (typeof config.codexPromptPrefix === "string" ? config.codexPromptPrefix : undefined) ||
      "",
  };
}

async function ensureInstance(instanceRepository: InstanceRepository, instanceId: string) {
  const instance = await instanceRepository.getById(instanceId);
  if (!instance) {
    throw new Error(`Instance not found: ${instanceId}`);
  }

  return instance;
}

function cutoffIso(now: Date, retentionDays: number) {
  return new Date(now.getTime() - retentionDays * DAY_MS).toISOString();
}

export function makeChatService({
  instanceRepository,
  conversationRepository,
  messageRepository,
  runTurnWithRetry = runCodexTurnWithRetry,
  now = () => new Date(),
  logger,
}: MakeChatServiceOptions): ChatService {
  async function maybePersistAutoBinding(instance: ProviderInstance, threadId: string | null) {
    if (instance.bindings.codexSessionId || !threadId) {
      return false;
    }

    await instanceRepository.update(instance.id, {
      bindings: {
        codexSessionId: threadId,
        codexSessionLabel: threadId,
        bindingUpdatedAt: now().toISOString(),
        bindingSource: "auto",
      },
    });
    return true;
  }

  async function pruneInstanceMessages(instance: ProviderInstance) {
    await messageRepository.prune({
      instanceId: instance.id,
      olderThan: cutoffIso(now(), instance.retentionDays),
    });
  }

  async function persistAssistantMessages(input: {
    instanceId: string;
    sessionId: string;
    source: "feishu" | "web-chat" | "system";
    texts: string[];
    timestamp: string;
  }) {
    if (input.texts.length === 0) {
      return [];
    }

    return messageRepository.appendMany(
      input.texts.map((text) => ({
        instanceId: input.instanceId,
        sessionId: input.sessionId,
        source: input.source,
        role: input.source === "system" ? "system" : "assistant",
        text,
        timestamp: input.timestamp,
        metadata: {},
      })),
    );
  }

  async function runCodexConversation(input: {
    instance: ProviderInstance;
    session: ConversationSession;
    source: "feishu" | "web-chat";
    prompt: string;
  }) {
    const config = normalizeCodexConfig(input.instance);
    let latestThreadId = input.instance.bindings.codexSessionId ?? input.session.codexThreadId ?? null;
    const assistantMessages: string[] = [];
    const log = withLogContext(logger, {
      scope: "chat",
      component: "chat-service",
      providerId: input.instance.provider,
      instanceId: input.instance.id,
      sessionId: input.session.id,
    });

    log.info(
      {
        event: "chat.turn.started",
        metadata: {
          source: input.source,
          hadBoundSession: Boolean(input.instance.bindings.codexSessionId),
          existingThreadId: latestThreadId,
        },
      },
      "started chat turn",
    );

    try {
      const result = await runTurnWithRetry({
        config,
        prompt: buildPrompt(config, input.prompt),
        threadId: latestThreadId,
        onEvent: async (event: CodexEvent) => {
          if (event.type === "thread.started" && event.thread_id) {
            latestThreadId = event.thread_id;
          }

          if (event.type === "turn.retry") {
            log.warn(
              {
                scope: "codex",
                event: "codex.turn.retry",
                metadata: {
                  source: input.source,
                  attempt: event.item?.attempt,
                  latestThreadId,
                },
              },
              "retrying Codex turn",
            );
          }

          if (event.type === "item.completed" && event.item?.type === "agent_message" && typeof event.item.text === "string") {
            assistantMessages.push(event.item.text);
          }
        },
      });

      latestThreadId = result.threadId || latestThreadId;
      const updatedSession = await conversationRepository.upsert({
        ...input.session,
        codexThreadId: latestThreadId,
      });
      const didAutoBind = await maybePersistAutoBinding(input.instance, latestThreadId);

      const timestamp = now().toISOString();
      const replies =
        assistantMessages.length > 0
          ? await persistAssistantMessages({
              instanceId: input.instance.id,
              sessionId: updatedSession.id,
              source: input.source,
              texts: assistantMessages,
              timestamp,
            })
          : await persistAssistantMessages({
              instanceId: input.instance.id,
              sessionId: updatedSession.id,
              source: "system",
              texts: ["Codex 本轮没有返回可展示的文本消息。"],
              timestamp,
            });

      if (didAutoBind && latestThreadId) {
        log.info(
          {
            scope: "platform",
            event: "binding.auto.created",
            metadata: {
              source: input.source,
              codexSessionId: latestThreadId,
            },
          },
          "persisted auto-created Codex binding",
        );
      }

      log.info(
        {
          scope: "codex",
          event: "codex.turn.completed",
          metadata: {
            source: input.source,
            threadId: latestThreadId,
            replyCount: replies.length,
            emptyAssistantOutput: assistantMessages.length === 0,
          },
        },
        "completed Codex turn",
      );

      await pruneInstanceMessages(input.instance);
      return {
        session: updatedSession,
        threadId: latestThreadId,
        replies,
      };
    } catch (error) {
      log.error(
        {
          scope: "codex",
          event: "codex.turn.failed",
          metadata: {
            source: input.source,
            threadId: latestThreadId,
            error: error instanceof Error ? error.message : String(error),
          },
        },
        "Codex turn failed",
      );
      throw error;
    }
  }

  return {
    async runWebChat({ instanceId, prompt }) {
      const instance = await ensureInstance(instanceRepository, instanceId);
      const session =
        (await conversationRepository.getBySessionKey(buildWebChatSessionKey(instanceId))) ??
        (await conversationRepository.upsert({
          instanceId,
          channel: "web-chat",
          sessionKey: buildWebChatSessionKey(instanceId),
          chatType: "web-chat",
          chatId: instanceId,
          userId: "",
          codexThreadId: null,
        }));

      await messageRepository.append({
        instanceId,
        sessionId: session.id,
        source: "web-chat",
        role: "user",
        text: prompt,
        timestamp: now().toISOString(),
        metadata: {},
      });

      const result = await runCodexConversation({
        instance,
        session,
        source: "web-chat",
        prompt,
      });

      return {
        sessionId: result.session.id,
        threadId: result.threadId,
        messages: await messageRepository.listBySession(result.session.id),
      };
    },

    async getWebChat(instanceId) {
      await ensureInstance(instanceRepository, instanceId);
      const session = await conversationRepository.getLatestByInstanceAndChannel(instanceId, "web-chat");
      if (!session) {
        return {
          session: null,
          messages: [],
        };
      }

      return {
        session,
        messages: await messageRepository.listBySession(session.id),
      };
    },

    async resetWebChat(instanceId) {
      await ensureInstance(instanceRepository, instanceId);
      const session = await conversationRepository.getLatestByInstanceAndChannel(instanceId, "web-chat");
      if (!session) {
        return;
      }

      await messageRepository.deleteBySessionId(session.id);
      await conversationRepository.deleteById(session.id);
    },

    async runFeishuChat({ instanceId, prompt, chatType, chatId, userId, metadata }) {
      const instance = await ensureInstance(instanceRepository, instanceId);
      const sessionKey = buildFeishuSessionKey({ instanceId, chatType, chatId, userId });
      const session =
        (await conversationRepository.getBySessionKey(sessionKey)) ??
        (await conversationRepository.upsert({
          instanceId,
          channel: "feishu",
          sessionKey,
          chatType,
          chatId,
          userId,
          codexThreadId: null,
        }));

      await messageRepository.append({
        instanceId,
        sessionId: session.id,
        source: "feishu",
        role: "user",
        text: prompt,
        timestamp: now().toISOString(),
        metadata: { ...(metadata ?? {}) },
      });

      const result = await runCodexConversation({
        instance,
        session,
        source: "feishu",
        prompt,
      });

      return {
        sessionId: result.session.id,
        threadId: result.threadId,
        replies: result.replies,
      };
    },
  };
}

export { buildFeishuSessionKey, buildWebChatSessionKey, normalizeCodexConfig };
