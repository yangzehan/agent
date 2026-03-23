import type { PropsWithChildren } from "react";

export function FieldBlock({
  label,
  help,
  children,
}: PropsWithChildren<{
  label: string;
  help?: string;
}>) {
  return (
    <label className="grid gap-2 text-sm">
      <span className="font-medium text-[color:var(--text)]">{label}</span>
      {help ? <span className="text-xs leading-5 text-[color:var(--muted)]">{help}</span> : null}
      {children}
    </label>
  );
}
