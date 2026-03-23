import type { FeishuClient } from "./feishu-client";
import { type LoggerLike, withLogContext } from "../../lib/logger";

export type SendTextMessageInput = {
  chatId: string;
  text: string;
  replyToMessageId?: string;
};

export type FeishuReplySender = {
  sendTextMessage(input: SendTextMessageInput): Promise<void>;
};

export function makeFeishuReplySender({
  client,
  logger,
}: {
  client: FeishuClient;
  logger?: LoggerLike;
}): FeishuReplySender {
  const log = withLogContext(logger, {
    component: "feishu-reply-sender",
  });

  return {
    async sendTextMessage({ chatId, text, replyToMessageId }) {
      if (replyToMessageId) {
        await client.request(`/im/v1/messages/${replyToMessageId}/reply`, {
          method: "POST",
          body: JSON.stringify({
            msg_type: "text",
            content: JSON.stringify({ text }),
          }),
        });
      } else {
        await client.request("/im/v1/messages?receive_id_type=chat_id", {
          method: "POST",
          body: JSON.stringify({
            receive_id: chatId,
            msg_type: "text",
            content: JSON.stringify({ text }),
          }),
        });
      }

      log.info(
        {
          event: "provider.reply.sent",
          chatId,
          replyToMessageId,
          textLength: text.length,
        },
        "feishu reply sent",
      );
    },
  };
}
