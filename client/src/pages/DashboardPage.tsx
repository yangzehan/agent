import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useI18n } from "../app/i18n";
import { getDashboard } from "../lib/api";

export function DashboardPage() {
  const { t } = useI18n();
  const dashboardQuery = useQuery({
    queryKey: ["dashboard"],
    queryFn: getDashboard,
  });
  const cards =
    dashboardQuery.data?.cards ?? [
      { id: "providers", title: t("dashboard.card.providers"), href: "/providers" },
      { id: "logs", title: t("dashboard.card.logs"), href: "/logs" },
    ];

  return (
    <section className="page-stack">
      <div className="page-hero">
        <p className="eyebrow">{t("dashboard.eyebrow")}</p>
        <h2 className="page-title">{t("dashboard.title")}</h2>
        <p className="page-copy">{t("dashboard.description")}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {cards.map((card) => (
          <Link key={card.id} to={card.href} className="dashboard-card">
            <p className="dashboard-card__eyebrow">{card.id}</p>
            <h3 className="dashboard-card__title">{card.title}</h3>
            <p className="dashboard-card__copy">
              {card.id === "logs" ? t("dashboard.card.logs.description") : t("dashboard.card.providers.description")}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
