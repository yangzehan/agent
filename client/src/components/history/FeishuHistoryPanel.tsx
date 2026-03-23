import { useI18n } from "../../app/i18n";
import type { FeishuHistoryItem } from "../../lib/types";

type FeishuHistoryPanelProps = {
  history: FeishuHistoryItem[];
};

export function FeishuHistoryPanel({ history }: FeishuHistoryPanelProps) {
  const { locale, t } = useI18n();

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-[color:var(--text)]">{t("instance.history")}</h3>
        <span className="text-sm text-[color:var(--muted)]">
          {locale === "zh-CN" ? `${history.length} ${t("instance.history.records")}` : `${history.length} ${t("instance.history.records")}`}
        </span>
      </div>
      {history.length === 0 ? (
        <p className="text-sm text-[color:var(--muted)]">{t("instance.history.empty")}</p>
      ) : (
        <div className="space-y-3">
          {history.map((item) => (
            <article key={item.messageId} className="rounded-[20px] border border-[color:var(--border)] bg-[color:var(--panel)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs uppercase tracking-[0.24em] text-[color:var(--muted)]">
                <span>{item.role}</span>
                <span>{item.chatType || t("instance.history.unknownChat")}</span>
                <span>{locale === "zh-CN" ? `${item.ageDays} 天前` : `${item.ageDays}d old`}</span>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[color:var(--text)]">{item.text}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
