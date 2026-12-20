import type { ModelSpec } from "../catalog/types";
import type { WorkloadLine } from "./types";

/**
 * Deterministic token-cost primitives.
 *
 * All prices in the catalog are USD per 1M tokens. Functions return USD and
 * keep full floating-point precision; round only when presenting results.
 *
 * Cache-write costs are not modelled: at monthly volumes the repeated prefix
 * is written once and read many times, so the write premium is amortised to
 * near zero. This assumption is recorded in the report assumptions.
 */

export type TokenProfile = Pick<
  WorkloadLine,
  | "requestsPerMonth"
  | "inputTokensPerRequest"
  | "outputTokensPerRequest"
  | "repeatedPrefixShare"
  | "batchEligibleShare"
>;

const PER_MILLION = 1_000_000;

function nonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Clamp a share to 0..1; non-finite input becomes 0. */
export function clampShare(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function splitInputTokens(
  line: TokenProfile,
  prefixShare: number,
): { fresh: number; cached: number } {
  const input = nonNegative(line.inputTokensPerRequest);
  const cached = input * prefixShare;
  return { fresh: input - cached, cached };
}

/** Cost of one request when every input token is billed at the standard rate. */
export function standardCostPerRequest(model: ModelSpec, line: TokenProfile): number {
  const input = nonNegative(line.inputTokensPerRequest);
  const output = nonNegative(line.outputTokensPerRequest);
  const p = model.pricing;
  return (input * p.inputPerM + output * p.outputPerM) / PER_MILLION;
}

/**
 * Cost of one request after prompt caching: the repeated prefix share is
 * billed at the model's cache-read price. Falls back to standard input pricing
 * when the model has no cache pricing.
 */
export function cachedCostPerRequest(model: ModelSpec, line: TokenProfile): number {
  const p = model.pricing;
  const output = nonNegative(line.outputTokensPerRequest);
  if (!p.cachingSupported) {
    return standardCostPerRequest(model, line);
  }
  const { fresh, cached } = splitInputTokens(line, clampShare(line.repeatedPrefixShare));
  return (
    (fresh * p.inputPerM + cached * p.cachedInputPerM + output * p.outputPerM) /
    PER_MILLION
  );
}

/**
 * Cost of one batch request after prompt caching: input, cached-input and
 * output tokens are billed at the provider's batch rates. Falls back to the
 * cached non-batch cost when the model has no batch discount.
 */
export function batchCostPerRequest(model: ModelSpec, line: TokenProfile): number {
  const p = model.pricing;
  if (!p.batchSupported) {
    return cachedCostPerRequest(model, line);
  }
  const output = nonNegative(line.outputTokensPerRequest);
  const prefixShare = p.cachingSupported ? clampShare(line.repeatedPrefixShare) : 0;
  const { fresh, cached } = splitInputTokens(line, prefixShare);
  return (
    (fresh * p.batchInputPerM +
      cached * p.batchCachedInputPerM +
      output * p.batchOutputPerM) /
    PER_MILLION
  );
}

function requests(line: TokenProfile): number {
  return nonNegative(line.requestsPerMonth);
}

/** Monthly cost on the current model at standard list prices (baseline). */
export function standardMonthlyCost(model: ModelSpec, line: TokenProfile): number {
  return requests(line) * standardCostPerRequest(model, line);
}

/** Monthly cost after the prompt-caching lever on one model. */
export function monthlyCostAfterCaching(model: ModelSpec, line: TokenProfile): number {
  return requests(line) * cachedCostPerRequest(model, line);
}

/**
 * Monthly cost after caching and batch: the batch-eligible share of requests
 * is billed at batch rates on top of caching; the rest stays at post-cache
 * standard rates. Models without batch pricing keep their post-cache cost.
 */
export function monthlyCostAfterCachingAndBatch(
  model: ModelSpec,
  line: TokenProfile,
): number {
  const total = requests(line);
  if (!model.pricing.batchSupported) {
    return total * cachedCostPerRequest(model, line);
  }
  const batchShare = clampShare(line.batchEligibleShare);
  const perRequest =
    (1 - batchShare) * cachedCostPerRequest(model, line) +
    batchShare * batchCostPerRequest(model, line);
  return total * perRequest;
}
