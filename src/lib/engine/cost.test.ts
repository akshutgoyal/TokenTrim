import { describe, expect, it } from "vitest";
import { getModel } from "../catalog/models";
import type { WorkloadLine } from "./types";
import {
  batchCostPerRequest,
  cachedCostPerRequest,
  clampShare,
  monthlyCostAfterCaching,
  monthlyCostAfterCachingAndBatch,
  standardCostPerRequest,
  standardMonthlyCost,
} from "./cost";

function line(overrides: Partial<WorkloadLine> = {}): WorkloadLine {
  return {
    id: "line-1",
    provider: "openai",
    modelId: "gpt-6-luna",
    requestsPerMonth: 10_000,
    inputTokensPerRequest: 1_000,
    outputTokensPerRequest: 500,
    taskType: "chat",
    qualityRequirement: "good-enough",
    repeatedPrefixShare: 0,
    batchEligibleShare: 0,
    ...overrides,
  };
}

describe("cost primitives", () => {
  it("computes standard monthly cost from published per-token prices", () => {
    // gpt-6-luna: $0.10 / 1M input, $0.50 / 1M output
    // 10M input tokens = $1.00, 5M output tokens = $2.50
    const model = getModel("gpt-6-luna");
    expect(standardMonthlyCost(model, line())).toBeCloseTo(3.5, 10);
    expect(standardCostPerRequest(model, line())).toBeCloseTo(0.00035, 12);
  });

  it("bills the repeated prefix at the cache-read price", () => {
    // gpt-6-luna cache read: $0.01 / 1M. 50% of 10M input tokens cached:
    // 5M * $0.10 = $0.50, 5M * $0.01 = $0.05, output $2.50 => $3.05
    const model = getModel("gpt-6-luna");
    const cached = line({ repeatedPrefixShare: 0.5 });
    expect(monthlyCostAfterCaching(model, cached)).toBeCloseTo(3.05, 10);
    expect(cachedCostPerRequest(model, cached)).toBeCloseTo(0.000305, 12);
  });

  it("applies batch pricing only to the batch-eligible share, on top of caching", () => {
    // Cached per-request: $0.000305.
    // Batch + cached per-request (gpt-6-luna batch rates $0.05 / $0.005 / $0.25):
    // 500 * 0.05 = 25, 500 * 0.005 = 2.5, 500 * 0.25 = 125 => $152.5 / 1M.
    // 60% standard-cached + 40% batch-cached = $0.000244 per request.
    const model = getModel("gpt-6-luna");
    const mixed = line({ repeatedPrefixShare: 0.5, batchEligibleShare: 0.4 });
    expect(batchCostPerRequest(model, mixed)).toBeCloseTo(0.0001525, 12);
    expect(monthlyCostAfterCachingAndBatch(model, mixed)).toBeCloseTo(2.44, 10);
  });

  it("prices a fully batched, fully cached line at batch cached rates", () => {
    const model = getModel("gpt-6-luna");
    const full = line({ repeatedPrefixShare: 0.5, batchEligibleShare: 1 });
    expect(monthlyCostAfterCachingAndBatch(model, full)).toBeCloseTo(1.525, 10);
  });

  it("combines Anthropic cache and batch rates exactly", () => {
    // claude-haiku-5.5: $0.10 in, $0.50 out, $0.01 cache read,
    // batch $0.05 / $0.25, batch cache read $0.005.
    // 10k req * 1k in = 10M input, 5M output, 80% cached prefix.
    // Standard = 10M*0.10 + 5M*0.50 = $3.50.
    // Cached = 2M*0.10 + 8M*0.01 + 5M*0.50 = $0.20 + $0.08 + $2.50 = $2.78.
    // Fully batched = 2M*0.05 + 8M*0.005 + 5M*0.25 = $0.10 + $0.04 + $1.25 = $1.39.
    const model = getModel("claude-haiku-5.5");
    const full = line({
      provider: "anthropic",
      modelId: "claude-haiku-5.5",
      repeatedPrefixShare: 0.8,
      batchEligibleShare: 1,
    });
    expect(standardMonthlyCost(model, full)).toBeCloseTo(3.5, 10);
    expect(monthlyCostAfterCaching(model, full)).toBeCloseTo(2.78, 10);
    expect(monthlyCostAfterCachingAndBatch(model, full)).toBeCloseTo(1.39, 10);
  });

  it("prices Gemini 4 Carbon batch + implicit cache rates", () => {
    // gemini-4-carbon: batch $2.00 in / $10.00 out, batch cached $0.10.
    // 1k req, 1k input each (50% prefix), 1k output each:
    // fresh 0.5M*$2 = $1, cached 0.5M*$0.10 = $0.05, output 1M*$10 = $10 => $11.05
    const model = getModel("gemini-4-carbon");
    const full = line({
      provider: "google",
      modelId: "gemini-4-carbon",
      requestsPerMonth: 1_000,
      inputTokensPerRequest: 1_000,
      outputTokensPerRequest: 1_000,
      repeatedPrefixShare: 0.5,
      batchEligibleShare: 1,
    });
    expect(monthlyCostAfterCachingAndBatch(model, full)).toBeCloseTo(11.05, 10);
  });

  it("treats batch as a no-op when the provider has no batch discount", () => {
    const model = getModel("deepseek-flash");
    const full = line({
      provider: "deepseek",
      modelId: "deepseek-flash",
      repeatedPrefixShare: 0.5,
      batchEligibleShare: 1,
    });
    expect(model.pricing.batchSupported).toBe(false);
    expect(monthlyCostAfterCachingAndBatch(model, full)).toBeCloseTo(
      monthlyCostAfterCaching(model, full),
      12,
    );
  });

  it("treats caching as a no-op when the model has no cache pricing", () => {
    const model = getModel("mistral-small-4");
    const full = line({
      provider: "mistral",
      modelId: "mistral-small-4",
      repeatedPrefixShare: 1,
    });
    expect(model.pricing.cachingSupported).toBe(false);
    expect(cachedCostPerRequest(model, full)).toBeCloseTo(
      standardCostPerRequest(model, full),
      12,
    );
    expect(monthlyCostAfterCaching(model, full)).toBeCloseTo(
      standardMonthlyCost(model, full),
      12,
    );
  });

  it("clamps out-of-range shares and ignores non-positive token counts", () => {
    const model = getModel("gpt-6-luna");
    expect(clampShare(2)).toBe(1);
    expect(clampShare(-0.5)).toBe(0);
    expect(clampShare(Number.NaN)).toBe(0);

    const over = line({ repeatedPrefixShare: 5, batchEligibleShare: -3 });
    // prefix clamped to 1: 10M * $0.01 + $2.50 = $2.60; batch share clamped to 0.
    expect(monthlyCostAfterCachingAndBatch(model, over)).toBeCloseTo(2.6, 10);

    const empty = line({
      requestsPerMonth: 0,
      inputTokensPerRequest: -100,
      outputTokensPerRequest: Number.NaN,
    });
    expect(standardMonthlyCost(model, empty)).toBe(0);
  });
});
