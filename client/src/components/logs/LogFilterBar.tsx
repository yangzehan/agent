import { DateTimePickerField } from "../common/DateTimePickerField";
import { FieldBlock } from "../common/FieldBlock";
import type { LogFilters } from "../../lib/types";
import { useI18n } from "../../app/i18n";

type LogFilterBarProps = {
  filters: LogFilters;
  onChange: (filters: LogFilters) => void;
  providers: Array<{ id: string; name: string }>;
  instances: Array<{ id: string; name: string }>;
};

export function LogFilterBar({ filters, onChange, providers, instances }: LogFilterBarProps) {
  const { t } = useI18n();

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
      <FieldBlock label={t("logs.search")}>
        <input
          aria-label={t("logs.search")}
          value={filters.q ?? ""}
          onChange={(event) => onChange({ ...filters, q: event.target.value })}
          className="input"
        />
      </FieldBlock>
      <FieldBlock label={t("logs.level")}>
        <select
          aria-label={t("logs.level")}
          value={filters.level ?? ""}
          onChange={(event) => onChange({ ...filters, level: event.target.value || undefined })}
          className="input"
        >
          <option value="">{t("logs.all")}</option>
          <option value="debug">debug</option>
          <option value="info">info</option>
          <option value="warn">warn</option>
          <option value="error">error</option>
        </select>
      </FieldBlock>
      <FieldBlock label={t("logs.provider")}>
        <select
          aria-label={t("logs.provider")}
          value={filters.providerId ?? ""}
          onChange={(event) =>
            onChange({
              ...filters,
              providerId: event.target.value || undefined,
              instanceId: undefined,
            })
          }
          className="input"
        >
          <option value="">{t("logs.providerAll")}</option>
          {providers.map((provider) => (
            <option key={provider.id} value={provider.id}>
              {provider.name}
            </option>
          ))}
        </select>
      </FieldBlock>
      <FieldBlock label={t("logs.instance")}>
        <select
          aria-label={t("logs.instance")}
          value={filters.instanceId ?? ""}
          onChange={(event) => onChange({ ...filters, instanceId: event.target.value || undefined })}
          className="input"
        >
          <option value="">{t("logs.instanceAll")}</option>
          {instances.map((instance) => (
            <option key={instance.id} value={instance.id}>
              {instance.name}
            </option>
          ))}
        </select>
      </FieldBlock>
      <DateTimePickerField
        label={t("logs.startTime")}
        value={filters.startTime}
        placeholder={t("logs.timePlaceholder")}
        clearLabel={t("logs.clearTime")}
        timeLabel={t("logs.time")}
        onChange={(value) => onChange({ ...filters, startTime: value })}
      />
      <DateTimePickerField
        label={t("logs.endTime")}
        value={filters.endTime}
        placeholder={t("logs.timePlaceholder")}
        clearLabel={t("logs.clearTime")}
        timeLabel={t("logs.time")}
        onChange={(value) => onChange({ ...filters, endTime: value })}
      />
    </div>
  );
}
