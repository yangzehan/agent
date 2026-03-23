import type { PropsWithChildren } from "react";
import { NavLink } from "react-router-dom";
import { useI18n } from "../../app/i18n";
import { LanguageSwitcher } from "./LanguageSwitcher";

export function AppShell({ children }: PropsWithChildren) {
  const { t } = useI18n();

  return (
    <div className="min-h-screen bg-[color:var(--bg)] text-[color:var(--text)]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(244,196,48,0.12),transparent_30%),radial-gradient(circle_at_bottom_right,rgba(22,163,74,0.1),transparent_24%)]" />
      <header className="relative border-b border-[color:var(--border)] bg-[color:var(--bg)]/85 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-[color:var(--accent)]">Bridge Ops</p>
            <h1 className="text-2xl font-semibold tracking-tight">Agent Platform</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <nav className="flex items-center gap-2 rounded-full border border-[color:var(--border)] bg-[color:var(--panel)] p-1">
              <NavLink to="/" end className="nav-link">
                {t("nav.dashboard")}
              </NavLink>
              <NavLink to="/providers" className="nav-link">
                {t("nav.providers")}
              </NavLink>
              <NavLink to="/logs" className="nav-link">
                {t("nav.logs")}
              </NavLink>
            </nav>
            <LanguageSwitcher />
          </div>
        </div>
      </header>
      <main className="relative mx-auto max-w-7xl px-6 py-8">{children}</main>
    </div>
  );
}
