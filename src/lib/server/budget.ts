import { createSharedState } from "./redis";

/**
 * Daily LLM spend guard.
 *
 * Before every model call we atomically reserve the call's worst-case cost
 * against `llm:budget:YYYY-MM-DD` (UTC). If the reservation would push the day
 * past the cap, the call never happens. After the call we reconcile the
 * reservation down to the actual token cost reported by the provider.
 */

const BUDGET_KEY_PREFIX = "llm:budget:";
const BUDGET_TTL_SECONDS = 2 * 86_400;

export function roundUsd(value: number, mode: "up" | "nearest" = "nearest"): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const scaled = value * 1_000_000;
  return (mode === "up" ? Math.ceil(scaled - 1e-9) : Math.round(scaled)) / 1_000_000;
}

/** UTC calendar day, e.g. "2026-12-20". */
export function budgetDateKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function budgetKey(now: Date = new Date()): string {
  return `${BUDGET_KEY_PREFIX}${budgetDateKey(now)}`;
}

export function secondsUntilUtcMidnight(now: Date = new Date()): number {
  const next = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
  );
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
}

export interface BudgetReservationResult {
  allowed: boolean;
  /** Total reserved for today after this request (or current total when denied). */
  spentUsd: number;
  limitUsd: number;
  key: string;
}

export async function reserveBudget(
  worstCaseUsd: number,
  limitUsd: number,
  now: Date = new Date(),
): Promise<BudgetReservationResult> {
  const backend = createSharedState();
  const key = budgetKey(now);
  const reservation = await backend.reserveBudget(
    key,
    roundUsd(worstCaseUsd, "up"),
    limitUsd,
    BUDGET_TTL_SECONDS,
  );
  return {
    allowed: reservation.allowed,
    spentUsd: reservation.value,
    limitUsd,
    key,
  };
}

/**
 * Replace a reservation with the call's actual cost. A negative delta returns
 * unused budget; a call that failed before reaching the provider passes 0.
 */
export async function reconcileBudget(
  key: string,
  reservedUsd: number,
  actualUsd: number,
): Promise<void> {
  const delta = roundUsd(actualUsd) - roundUsd(reservedUsd, "up");
  if (Math.abs(delta) < 1e-9) return;
  const backend = createSharedState();
  await backend.incrByFloat(key, delta);
  await backend.expire(key, BUDGET_TTL_SECONDS);
}
