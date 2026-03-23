import type { InstanceRepository } from "../repositories/instance-repository";
import type { ConversationRepository } from "../repositories/conversation-repository";
import type { MessageRepository } from "../repositories/message-repository";

const DAY_MS = 24 * 60 * 60 * 1000;

export type FeishuHistoryItem = {
  messageId: string;
  sessionId: string;
  sessionKey: string;
  chatType: string;
  chatId: string;
  userId: string;
  role: string;
  text: string;
  timestamp: string;
  ageDays: number;
  metadata: Record<string, unknown>;
};

export type HistoryService = {
  getFeishuHistory(instanceId: string): Promise<FeishuHistoryItem[]>;
};

type MakeHistoryServiceOptions = {
  instanceRepository: InstanceRepository;
  conversationRepository: ConversationRepository;
  messageRepository: MessageRepository;
  now?: () => Date;
};

function retentionCutoff(now: Date, retentionDays: number) {
  return new Date(now.getTime() - retentionDays * DAY_MS).toISOString();
}

export function makeHistoryService({
  instanceRepository,
  conversationRepository,
  messageRepository,
  now = () => new Date(),
}: MakeHistoryServiceOptions): HistoryService {
  return {
    async getFeishuHistory(instanceId) {
      const instance = await instanceRepository.getById(instanceId);
      if (!instance) {
        throw new Error(`Instance not found: ${instanceId}`);
      }

      await messageRepository.prune({
        instanceId,
        olderThan: retentionCutoff(now(), instance.retentionDays),
        sources: ["feishu"],
      });

      const [messages, sessions] = await Promise.all([
        messageRepository.listByInstanceAndSource(instanceId, "feishu"),
        conversationRepository.listByInstance(instanceId),
      ]);

      const sessionMap = new Map(sessions.map((session) => [session.id, session]));
      return messages
        .sort((left, right) => right.timestamp.localeCompare(left.timestamp))
        .map((message) => {
          const session = sessionMap.get(message.sessionId);
          const ageDays = Math.floor((now().getTime() - new Date(message.timestamp).getTime()) / DAY_MS);
          return {
            messageId: message.id,
            sessionId: message.sessionId,
            sessionKey: session?.sessionKey || "",
            chatType: session?.chatType || "",
            chatId: session?.chatId || "",
            userId: session?.userId || "",
            role: message.role,
            text: message.text,
            timestamp: message.timestamp,
            ageDays,
            metadata: { ...message.metadata },
          };
        });
    },
  };
}
