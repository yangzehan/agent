import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { FeishuHistoryPanel } from "../components/history/FeishuHistoryPanel";
import { SectionCard } from "../components/common/SectionCard";
import { useI18n } from "../app/i18n";
import { getInstanceHistory } from "../lib/api";

export function ProviderInstanceHistoryPage() {
  const { providerId = "feishu", instanceId = "" } = useParams();
  const { t } = useI18n();
  const historyQuery = useQuery({
    queryKey: ["provider", providerId, "instance", instanceId, "history"],
    queryFn: () => getInstanceHistory(providerId, instanceId),
    enabled: Boolean(instanceId),
  });

  return (
    <SectionCard title={t("instance.history")} description={t("instance.history.empty")}>
      <FeishuHistoryPanel history={historyQuery.data ?? []} />
    </SectionCard>
  );
}
