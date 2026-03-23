export function StatusBadge({ tone, children }: { tone: "idle" | "online" | "warning"; children: string }) {
  const className =
    tone === "online"
      ? "bg-emerald-500/15 text-emerald-200"
      : tone === "warning"
        ? "bg-amber-500/15 text-amber-200"
        : "bg-slate-800 text-slate-300";

  return <span className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] ${className}`}>{children}</span>;
}
