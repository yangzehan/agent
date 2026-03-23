import { useI18n } from "../../app/i18n";
import type { MessageRecord } from "../../lib/types";

type WebChatPanelProps = {
  prompt: string;
  onPromptChange: (value: string) => void;
  onSend: () => void;
  onReset: () => void;
  isSending: boolean;
  messages: MessageRecord[];
};

export function WebChatPanel({
  prompt,
  onPromptChange,
  onSend,
  onReset,
  isSending,
  messages,
}: WebChatPanelProps) {
  const { t } = useI18n();

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-[color:var(--text)]">{t("instance.chat")}</h3>
        <button type="button" onClick={onReset} className="button">
          {t("instance.chat.reset")}
        </button>
      </div>
      <div className="grid gap-3">
        {messages.length === 0 ? (
          <p className="text-sm text-[color:var(--muted)]">{t("instance.chat.empty")}</p>
        ) : (
          messages.map((message) => (
            <article
              key={message.id}
              className={`rounded-[20px] p-4 text-sm ${
                message.role === "user"
                  ? "ml-auto max-w-[80%] bg-[color:var(--panel-strong)] text-[color:var(--text)]"
                  : message.role === "assistant"
                    ? "max-w-[85%] bg-emerald-500/10 text-emerald-100"
                    : "max-w-[85%] bg-amber-500/10 text-amber-100"
              }`}
            >
              <p className="mb-1 text-xs uppercase tracking-[0.24em] text-[color:var(--muted)]">
                {message.role === "user"
                  ? t("instance.chat.role.user")
                  : message.role === "assistant"
                    ? t("instance.chat.role.assistant")
                    : t("instance.chat.role.system")}
              </p>
              <p className="whitespace-pre-wrap leading-6">{message.text}</p>
            </article>
          ))
        )}
      </div>
      <div className="space-y-3">
        <textarea
          aria-label={t("instance.chat.prompt")}
          value={prompt}
          onChange={(event) => onPromptChange(event.target.value)}
          className="input min-h-28 w-full"
          placeholder={t("instance.chat.placeholder")}
        />
        <button type="button" onClick={onSend} disabled={isSending || !prompt.trim()} className="button button-primary disabled:opacity-50">
          {isSending ? t("instance.chat.sending") : t("instance.chat.send")}
        </button>
      </div>
    </section>
  );
}
