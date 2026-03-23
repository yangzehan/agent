export const DEFAULT_RETENTION_DAYS = 4;

export function normalizeRetentionDays(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_RETENTION_DAYS;
  }

  const rounded = Math.trunc(value);
  return rounded > 0 ? rounded : DEFAULT_RETENTION_DAYS;
}
