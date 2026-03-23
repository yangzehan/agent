import type { PropsWithChildren, ReactNode } from "react";

export function SectionCard({
  title,
  description,
  actions,
  children,
}: PropsWithChildren<{
  title: string;
  description?: string;
  actions?: ReactNode;
}>) {
  return (
    <section className="section-card">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold text-[color:var(--text)]">{title}</h3>
          {description ? <p className="max-w-3xl text-sm leading-6 text-[color:var(--muted)]">{description}</p> : null}
        </div>
        {actions}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
