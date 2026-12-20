/** Presentation helpers. Money is only rounded here, at the edge of the UI. */

export function formatUsd(
  value: number,
  options: { decimals?: number } = {},
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const decimals = options.decimals ?? (abs >= 1000 ? 0 : 2);
  const sign = safe < 0 && abs > 0.004 ? "-" : "";
  return `${sign}$${abs.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

/** Whole-dollar headline figure, e.g. "$1,753". Small values keep cents. */
export function formatUsdHeadline(value: number): string {
  const abs = Math.abs(value);
  return formatUsd(value, { decimals: abs > 0 && abs < 100 ? 2 : 0 });
}

/** Small per-request figures: $0.00035, $0.0350, $1.75. */
export function formatPerRequest(value: number): string {
  const safe = Number.isFinite(value) && value > 0 ? value : 0;
  if (safe === 0) return "$0";
  const decimals = safe >= 1 ? 2 : safe >= 0.01 ? 4 : 5;
  return `$${safe.toFixed(decimals)}`;
}

export function formatPercent(rate: number, decimals = 0): string {
  const safe = Number.isFinite(rate) ? rate : 0;
  const value = (safe * 100).toFixed(decimals);
  return `${value.replace(/\.0+$/, "")}%`;
}

/** 40000 -> "40k", 1200000 -> "1.2M". Used for compact workload summaries. */
export function formatCompact(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  if (abs >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  }
  if (abs >= 1_000) {
    return `${(safe / 1_000).toFixed(abs >= 100_000 ? 0 : 1).replace(/\.0$/, "")}k`;
  }
  return String(safe);
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
