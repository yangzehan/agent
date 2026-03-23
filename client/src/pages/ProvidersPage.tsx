import { useQuery } from "@tanstack/react-query";
import { ProviderCard } from "../components/providers/ProviderCard";
import { useI18n } from "../app/i18n";
import { getProviders } from "../lib/api";

export function ProvidersPage() {
  const { t } = useI18n();
  const providersQuery = useQuery({
    queryKey: ["providers"],
    queryFn: getProviders,
  });
  const providers = (providersQuery.data?.providers ?? []).filter((provider) => provider.status === "available");

  return (
    <section className="page-stack">
      <div className="page-hero">
        <p className="eyebrow">{t("providers.eyebrow")}</p>
        <h2 className="page-title">{t("providers.title")}</h2>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {providers.map((provider) => (
          <ProviderCard key={provider.id} provider={provider} />
        ))}
      </div>
    </section>
  );
}
