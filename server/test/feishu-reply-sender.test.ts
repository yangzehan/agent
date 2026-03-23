// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { makeFeishuReplySender } from "../src/providers/feishu/feishu-reply-sender";

describe("feishu reply sender", () => {
  it("uses the Feishu reply endpoint when replying to an existing message", async () => {
    const request = vi.fn(async () => ({}));
    const sender = makeFeishuReplySender({
      client: {
        request,
      } as never,
      logger: {
        info() {},
        warn() {},
        error() {},
        debug() {},
      },
    });

    await sender.sendTextMessage({
      chatId: "oc_chat_1",
      text: "hello",
      replyToMessageId: "om_reply_1",
    });

    expect(request).toHaveBeenCalledTimes(1);
    const [pathname, init] = request.mock.calls[0] as unknown as [string, { method?: string; body?: string }];

    expect(pathname).toBe("/im/v1/messages/om_reply_1/reply");
    expect(init).toMatchObject({
      method: "POST",
    });
    expect(JSON.parse(String(init.body || "{}"))).toEqual({
      msg_type: "text",
      content: JSON.stringify({ text: "hello" }),
    });
  });
});
