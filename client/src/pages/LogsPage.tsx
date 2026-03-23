import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LogFilterBar } from "../components/logs/LogFilterBar";
import { LogStreamPanel } from "../components/logs/LogStreamPanel";
import { SectionCard } from "../components/common/SectionCard";
import { useI18n } from "../app/i18n";
import { createLogsStream, getLogs, getProviderInstances, getProviders } from "../lib/api";
import type { LogFilters, PlatformLogRecord } from "../lib/types";

export function LogsPage() {
  const { t } = useI18n();
  const [filters, setFilters] = useState<LogFilters>({});
  const [liveLogs, setLiveLogs] = useState<PlatformLogRecord[]>([]);

  const logsQuery = useQuery({
    queryKey: ["logs", filters],
    queryFn: () => getLogs(filters),
  });
  const providersQuery = useQuery({
    queryKey: ["providers"],
    queryFn: getProviders,
  });
  const availableProviders = (providersQuery.data?.providers ?? []).filter((provider) => provider.status === "available");
  const instancesQuery = useQuery({
    queryKey: ["logs", "instances", filters.providerId, availableProviders.map((provider) => provider.id).join(",")],
    enabled: availableProviders.length > 0,
    queryFn: async () => {
      const providerIds = filters.providerId
        ? [filters.providerId]
        : availableProviders.map((provider) => provider.id);
      const payload = await Promise.all(
        providerIds.map(async (providerId) => {
          const response = await getProviderInstances(providerId);
          return response.instances.map(({ instance }) => ({
            id: instance.id,
            name: instance.name,
            providerId,
          }));
        }),
      );

      return payload.flat();
    },
  });

  useEffect(() => {
    const stream = createLogsStream(filters);
    stream.onmessage = (event) => {
      const record = JSON.parse(event.data) as PlatformLogRecord;
      setLiveLogs((current) => [record, ...current.filter((item) => item.id !== record.id)]);
    };

    return () => {
      stream.close();
    };
  }, [filters]);

  const logs = [...liveLogs, ...(logsQuery.data?.logs ?? []).filter((item) => !liveLogs.some((live) => live.id === item.id))];
  const providerOptions = availableProviders.map((provider) => ({
    id: provider.id,
    name: provider.name,
  }));
  const instanceOptions = (instancesQuery.data ?? []).filter((instance) =>
    filters.providerId ? instance.providerId === filters.providerId : true,
  );

  return (
    <section className="page-stack">
      <div className="page-hero">
        <p className="eyebrow">{t("nav.logs")}</p>
        <h2 className="page-title">{t("logs.title")}</h2>
        <p className="page-copy">{t("logs.description")}</p>
      </div>
      <SectionCard title={t("logs.title")} description={t("logs.description")}>
        <LogFilterBar filters={filters} onChange={setFilters} providers={providerOptions} instances={instanceOptions} />
        <div className="mt-5">
          <LogStreamPanel logs={logs} />
        </div>
      </SectionCard>
    </section>
  );
}
