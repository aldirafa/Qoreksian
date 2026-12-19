/** Locale-aware formatting helpers. */

export function formatBytes(bytes: number, locale: string): string {
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(gb)} GB`;
  }
  const mb = bytes / 1024 ** 2;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(mb)} MB`;
}

export function formatNumber(n: number, locale: string, digits = 1): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);
}

export function formatSeconds(ms: number, locale: string): string {
  return `${formatNumber(ms / 1000, locale, 1)} s`;
}

export function percent(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((done / total) * 100));
}
