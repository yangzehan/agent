import { useI18n } from "../../app/i18n";
import type { InstanceSummary } from "../../lib/types";
import { StatusBadge } from "../common/StatusBadge";
import { InstanceActions } from "./InstanceActions";

type InstanceListProps = {
  providerId: string;
  instances: InstanceSummary[];
  onStart: (instanceId: string, instanceName: string) => void;
  onStop: (instanceId: string, instanceName: string) => void;
  onCheck: (instanceId: string, instanceName: string) => void;
  onDuplicate: (instanceId: string, instanceName: string) => void;
  onDelete: (instanceId: string) => void;
};

export function InstanceList({
  providerId,
  instances,
  onStart,
  onStop,
  onCheck,
  onDuplicate,
  onDelete,
}: InstanceListProps) {
  const { locale, t } = useI18n();

  if (instances.length === 0) {
    return (
      <div className="rounded-[28px] border border-dashed border-[color:var(--border)] bg-[color:var(--panel)] p-8 text-center text-[color:var(--muted)]">
        {t("providers.empty")}
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      {instances.map(({ instance, runtime }) => (
        <article key={instance.id} className="section-card">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <h3 className="text-xl font-semibold text-[color:var(--text)]">{instance.name}</h3>
                <StatusBadge tone={runtime.connected ? "online" : runtime.lastError ? "warning" : "idle"}>
                  {runtime.connected
                    ? t("instance.status.online")
                    : instance.enabled
                      ? t("instance.status.starting")
                      : t("instance.status.idle")}
                </StatusBadge>
              </div>
              <p className="text-sm text-[color:var(--muted)]">
                {locale === "zh-CN" ? `保留 ${instance.retentionDays} 天` : `Retention ${instance.retentionDays} days`}
              </p>
              <div className="grid gap-2 text-sm text-[color:var(--muted)] md:grid-cols-3">
                <span>
                  {locale === "zh-CN" ? "已启用" : "Enabled"}：{instance.enabled ? t("common.yes") : t("common.no")}
                </span>
                <span>{locale === "zh-CN" ? `排队中：${runtime.queuedSessions}` : `Queued: ${runtime.queuedSessions}`}</span>
                <span>
                  {runtime.lastError
                    ? `${t("instance.status.errorPrefix")}: ${runtime.lastError}`
                    : t("instance.status.noRuntimeErrors")}
                </span>
              </div>
            </div>
            <InstanceActions
              providerId={providerId}
              instanceId={instance.id}
              enabled={instance.enabled}
              onStart={() => onStart(instance.id, instance.name)}
              onStop={() => onStop(instance.id, instance.name)}
              onCheck={() => onCheck(instance.id, instance.name)}
              onDuplicate={() => onDuplicate(instance.id, instance.name)}
              onDelete={() => onDelete(instance.id)}
            />
          </div>
        </article>
      ))}
    </div>
  );
}
