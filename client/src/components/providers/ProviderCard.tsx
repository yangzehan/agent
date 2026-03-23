import { Link } from "react-router-dom";
import { useI18n } from "../../app/i18n";
import type { ProviderSummary } from "../../lib/types";

type ProviderCardProps = {
  provider: ProviderSummary;
};

export function ProviderCard({ provider }: ProviderCardProps) {
  const { locale, t } = useI18n();
  const available = provider.status === "available";
  const translatedDescription = (() => {
    const key = `provider.${provider.id}.description`;
    const translated = t(key);
    return translated === key ? provider.description : translated;
  })();

  return (
    <article className="section-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm uppercase tracking-[0.25em] text-[color:var(--muted)]">{provider.id}</p>
          <h2 className="mt-2 text-2xl font-semibold text-[color:var(--text)]">{provider.name}</h2>
          <p className="mt-3 text-sm leading-6 text-[color:var(--muted)]">{translatedDescription}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] ${available ? "bg-emerald-500/15 text-emerald-200" : "bg-slate-800 text-slate-400"}`}>
          {available ? t("providers.available") : t("providers.comingSoon")}
        </span>
      </div>
      <div className="mt-6 flex items-center justify-between">
        <div className="text-sm text-[color:var(--muted)]">
          {provider.instanceCount !== undefined
            ? locale === "zh-CN"
              ? `${provider.instanceCount} 个实例`
              : `${provider.instanceCount} instances`
            : locale === "zh-CN"
              ? "预留位置"
              : "Reserved slot"}
        </div>
        {available ? (
          <Link to={`/providers/${provider.id}`} className="button button-primary">
            {t("providers.open")}
          </Link>
        ) : null}
      </div>
    </article>
  );
}
