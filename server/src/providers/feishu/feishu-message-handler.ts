import type { MessageRepository } from "../../repositories/message-repository";
import type { ChatService } from "../../services/chat-service";
import { type LoggerLike, withLogContext } from "../../lib/logger";
import type { FeishuReplySender } from "./feishu-reply-sender";

type FeishuMessageEvent = {
  header?: {
    event_id?: string;
    event_type?: string;
  };
  event?: {
    sender?: {
      sender_id?: {
        open_id?: string;
        user_id?: string;
        union_id?: string;
      };
      sender_type?: string;
    };
    message?: {
      message_id?: string;
      chat_id?: string;
      chat_type?: string;
      message_type?: string;
      content?: string;
      mentions?: Array<{
        key?: string;
        name?: string;
        id?: {
          open_id?: string;
          user_id?: string;
          union_id?: string;
        };
      }>;
    };
  };
};

type FeishuIncomingMessage = NonNullable<NonNullable<FeishuMessageEvent["event"]>["message"]>;

function getMessageText(content: string | undefined) {
  if (!content) {
    return "";
  }

  try {
    const parsed = JSON.parse(content) as { text?: unknown };
    if (typeof parsed.text === "string") {
      return parsed.text;
    }
  } catch {
    return "";
  }

  return "";
}

function extractPrompt(message: FeishuIncomingMessage | undefined) {
  const text = getMessageText(message?.content);
  const mentions = Array.isArray(message?.mentions) ? message.mentions : [];
  let normalized = text;

  for (const mention of mentions) {
    const key = String(mention?.key || "").trim();
    if (!key) {
      continue;
    }

    normalized = normalized.replaceAll(key, " ");
  }

  return normalized
    .replace(/<at\b[^>]*>.*?<\/at>/g, " ")
    .replace(/\u200b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function hasProcessedMessageId(messageRepository: MessageRepository, instanceId: string, messageId: string) {
  const messages = await messageRepository.listByInstanceAndSource(instanceId, "feishu");
  return messages.some(
    (message) => message.role === "user" && String(message.metadata.externalMessageId || "") === messageId,
  );
}

export function makeFeishuMessageEventHandler({
  instanceId,
  chatService,
  messageRepository,
  replySender,
  logger,
}: {
  instanceId: string;
  chatService: ChatService;
  messageRepository: MessageRepository;
  replySender: FeishuReplySender;
  logger?: LoggerLike;
}) {
  const log = withLogContext(logger, {
    component: "feishu-message-handler",
    instanceId,
  });
  const inFlightMessageIds = new Set<string>();

  return async (payload: Record<string, unknown>) => {
    const event = payload as FeishuMessageEvent;
    const eventType = event.header?.event_type || "";
    if (eventType && eventType !== "im.message.receive_v1") {
      log.debug({ event: "provider.event.ignored", eventType }, "ignored unsupported Feishu event");
      return;
    }

    const messageId = String(event.event?.message?.message_id || "").trim();
    const chatId = String(event.event?.message?.chat_id || "").trim();
    const chatType = String(event.event?.message?.chat_type || "").trim() as "p2p" | "group";
    const messageType = String(event.event?.message?.message_type || "").trim();
    const userId = String(
      event.event?.sender?.sender_id?.open_id ||
        event.event?.sender?.sender_id?.user_id ||
        event.event?.sender?.sender_id?.union_id ||
        "",
    ).trim();
    const prompt = extractPrompt(event.event?.message);

    if (!messageId || !chatId || !chatType) {
      log.warn({ event: "provider.message.malformed", messageId, chatId, chatType }, "ignored malformed Feishu message event");
      return;
    }

    if (messageType && messageType !== "text") {
      log.info({ event: "provider.message.ignored_non_text", messageId, messageType }, "ignored non-text Feishu message");
      return;
    }

    if (!prompt) {
      log.info({ event: "provider.message.ignored_empty", messageId }, "ignored empty Feishu text message");
      return;
    }

    if (inFlightMessageIds.has(messageId) || (await hasProcessedMessageId(messageRepository, instanceId, messageId))) {
      log.info({ event: "provider.message.ignored_duplicate", messageId }, "ignored duplicate Feishu message");
      return;
    }

    inFlightMessageIds.add(messageId);
    log.info(
      {
        event: "provider.message.received",
        eventId: event.header?.event_id || "",
        messageId,
        chatId,
        chatType,
        userId,
      },
      "received Feishu message",
    );

    try {
      const result = await chatService.runFeishuChat({
        instanceId,
        prompt,
        chatType,
        chatId,
        userId,
        metadata: {
          externalMessageId: messageId,
          externalEventId: event.header?.event_id || "",
          senderUserId: userId,
        },
      });

      for (const reply of result.replies) {
        const text = reply.text.trim();
        if (!text) {
          continue;
        }

        await replySender.sendTextMessage({
          chatId,
          text,
          replyToMessageId: messageId,
        });
      }

      log.info(
        {
          event: "provider.reply.completed",
          messageId,
          chatId,
          threadId: result.threadId,
          replyCount: result.replies.length,
        },
        "completed Feishu message turn",
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error(
        {
          event: "provider.reply.failed",
          messageId,
          chatId,
          error: message,
        },
        "Feishu message turn failed",
      );
      throw error;
    } finally {
      inFlightMessageIds.delete(messageId);
    }
  };
}
