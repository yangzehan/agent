import type { PlatformLogRecord } from "../../lib/types";
import { useI18n } from "../../app/i18n";

function formatLogTimestamp(timestamp: string) {
  const value = new Date(timestamp);
  if (Number.isNaN(value.getTime())) {
    return timestamp;
  }

  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  const day = String(value.getUTCDate()).padStart(2, "0");
  const hours = String(value.getUTCHours()).padStart(2, "0");
  const minutes = String(value.getUTCMinutes()).padStart(2, "0");
  const seconds = String(value.getUTCSeconds()).padStart(2, "0");

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds} UTC`;
}

export function LogStreamPanel({ logs }: { logs: PlatformLogRecord[] }) {
  const { t } = useI18n();

  if (logs.length === 0) {
    return (
      <div className="rounded-[28px] border border-dashed border-[color:var(--border)] bg-[color:var(--panel)] p-8 text-sm text-[color:var(--muted)]">
        {t("logs.empty")}
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {logs.map((log) => (
        <article key={log.id} className="rounded-[24px] border border-[color:var(--border)] bg-[color:var(--panel)] p-4">
          <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.24em] text-[color:var(--muted)]">
            <time dateTime={log.timestamp}>{formatLogTimestamp(log.timestamp)}</time>
            <span>{log.level}</span>
            <span>{log.scope}</span>
            <span>{log.providerId ?? t("logs.platform")}</span>
            {log.instanceId ? <span>{log.instanceId}</span> : null}
          </div>
          <p className="mt-3 text-sm font-medium text-[color:var(--text)]">{log.message}</p>
          <p className="mt-2 text-xs text-[color:var(--muted)]">{log.event}</p>
        </article>
      ))}
    </div>
  );
}
