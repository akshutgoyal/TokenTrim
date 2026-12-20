import { describe, expect, it } from "vitest";
import { MODELS, getModel } from "../catalog/models";
import { QUALITY_REQUIREMENTS, TASK_TYPES } from "../catalog/types";
import {
  COMMITTED_CAPACITY_DISCOUNT,
  ENGINE_VERSION,
  ROUTING_EASY_SHARE,
  analyzeLine,
  analyzeWorkload,
  rankModelOptions,
} from "./analyze";
import {
  monthlyCostAfterCaching,
  monthlyCostAfterCachingAndBatch,
  standardMonthlyCost,
} from "./cost";
import { LEVER_IDS, type WorkloadLine } from "./types";

function line(overrides: Partial<WorkloadLine> = {}): WorkloadLine {
  return {
    id: "line-1",
    provider: "openai",
    modelId: "gpt-6.3-astra",
    requestsPerMonth: 10_000,
    inputTokensPerRequest: 1_000,
    outputTokensPerRequest: 500,
    taskType: "chat",
    qualityRequirement: "must-stay-frontier",
    repeatedPrefixShare: 0,
    batchEligibleShare: 0,
    ...overrides,
  };
}

function expectBooksBalance(result: ReturnType<typeof analyzeLine>): void {
  const leverSum = LEVER_IDS.reduce((sum, id) => sum + result.leverSavings[id], 0);
  expect(leverSum).toBeCloseTo(result.currentMonthlyCost - result.optimizedMonthlyCost, 9);
  expect(result.monthlySavings).toBeCloseTo(leverSum, 9);
  expect(result.annualSavings).toBeCloseTo(result.monthlySavings * 12, 9);
}

describe("ranking and recommendations", () => {
  it("only ranks models that meet the quality requirement for the task", () => {
    const ranked = rankModelOptions(
      line({ taskType: "classification", qualityRequirement: "must-stay-frontier" }),
    );
    expect(ranked.length).toBeGreaterThan(0);
    for (const model of ranked) {
      expect(model.taskTiers.classification).toBe("frontier");
    }
  });

  it("picks the cheapest frontier model for a must-stay-frontier chat line", () => {
    const result = analyzeLine(line());
    // Cheapest frontier chat model on $1k in / 500 out per request is Gemini 4 Neon.
    expect(result.recommendedModelId).toBe("gemini-4-neon");
    expect(result.currentMonthlyCost).toBeCloseTo(280, 9);
    expect(result.recommendedStandardMonthlyCost).toBeCloseTo(105, 9);
    expect(result.leverSavings.downgrade).toBeCloseTo(175, 9);
    // Routing is switched off for frontier-only lines.
    expect(result.routedModelId).toBeNull();
    expect(result.leverSavings.routing).toBe(0);
    expect(result.leverSavings["committed-capacity"]).toBeCloseTo(21, 9);
    expect(result.optimizedMonthlyCost).toBeCloseTo(84, 9);
    expect(result.monthlySavings).toBeCloseTo(196, 9);
    expect(result.annualSavings).toBeCloseTo(2352, 9);
    expectBooksBalance(result);
  });

  it("offers the three cheapest eligible options with deterministic order", () => {
    const result = analyzeLine(line());
    expect(result.topOptions.length).toBe(3);
    const costs = result.topOptions.map((o) => o.monthlyCost);
    expect(costs).toEqual([...costs].sort((a, b) => a - b));
    expect(result.topOptions[0].isRecommended).toBe(true);
    expect(result.topOptions[0].isCurrent).toBe(false);
    for (const option of result.topOptions) {
      expect(option.tradeoff.length).toBeGreaterThan(10);
      expect(option.qualityTier).toBe("frontier");
    }
    expect(analyzeLine(line())).toEqual(result);
  });
});

describe("lever ordering and no double-counting", () => {
  it("applies caching to the recommended model, not the replaced model", () => {
    // Current: GPT-6.3 Astra ($8 in, $0.40 cache read).
    // Recommended for classification + good-enough at a high-input, low-output
    // mix: Claude Haiku 5.5 ($0.10 in, $0.01 cache read, $0.50 out,
    // batch $0.05/$0.25/$0.005), just ahead of GPT-6 Luna and Mistral 5 Nano.
    const input = line({
      taskType: "classification",
      qualityRequirement: "good-enough",
      requestsPerMonth: 10_000,
      inputTokensPerRequest: 8_000,
      outputTokensPerRequest: 100,
      repeatedPrefixShare: 0.7,
      batchEligibleShare: 0.5,
    });
    const result = analyzeLine(input);
    expect(result.recommendedModelId).toBe("claude-haiku-5.5");

    const recommended = getModel("claude-haiku-5.5");
    const astra = getModel("gpt-6.3-astra");

    // Baseline: 10k * (8000*$0.10 + 100*$0.50)/1M = $8.50
    expect(result.recommendedStandardMonthlyCost).toBeCloseTo(8.5, 9);

    // Caching is priced on Haiku: 2400 fresh at $0.10, 5600 cached at $0.01,
    // 100 output at $0.50 => $346/1M per request => $3.46/mo. Saving $5.04.
    const expectedCaching =
      standardMonthlyCost(recommended, input) - monthlyCostAfterCaching(recommended, input);
    expect(expectedCaching).toBeCloseTo(5.04, 9);
    expect(result.leverSavings.caching).toBeCloseTo(5.04, 9);

    // Had we (wrongly) applied caching to Astra the "saving" would be ~$425.60.
    const astraCacheSaving =
      standardMonthlyCost(astra, input) - monthlyCostAfterCaching(astra, input);
    expect(astraCacheSaving).toBeGreaterThan(400);
    expect(result.leverSavings.caching).toBeLessThan(10);

    // Batch is applied after caching: batch+cached request costs $173/1M;
    // 50% eligible => $259.5/1M => $2.595/mo. Saving $0.865.
    const expectedBatch =
      monthlyCostAfterCaching(recommended, input) -
      monthlyCostAfterCachingAndBatch(recommended, input);
    expect(expectedBatch).toBeCloseTo(0.865, 9);
    expect(result.leverSavings.batch).toBeCloseTo(0.865, 9);
    expect(monthlyCostAfterCachingAndBatch(recommended, input)).toBeCloseTo(2.595, 9);

    // Routing finds nothing strictly cheaper for this fully cached/batched line.
    expect(result.leverSavings.routing).toBe(0);
    expectBooksBalance(result);
  });

  it("routes 30% of easy chat requests to the cheapest small model", () => {
    // Good-enough chat on Astra: cheapest eligible is Mistral 5 Flash ($5.10/10k).
    // The cheapest small-class model is Mistral 5 Nano ($2.55/10k).
    const input = line({ qualityRequirement: "good-enough" });
    const result = analyzeLine(input);
    expect(result.recommendedModelId).toBe("mistral-5-flash");
    expect(result.recommendedStandardMonthlyCost).toBeCloseTo(5.1, 9);
    expect(result.routedModelId).toBe("mistral-5-nano");

    const nano = getModel("mistral-5-nano");
    const nanoCost = standardMonthlyCost(nano, input);
    expect(nanoCost).toBeCloseTo(2.55, 9);

    const expectedRouting = ROUTING_EASY_SHARE * (5.1 - nanoCost);
    expect(result.leverSavings.routing).toBeCloseTo(expectedRouting, 9);
    expect(result.leverSavings.routing).toBeCloseTo(0.765, 9);

    // Committed capacity applies to what is left after routing.
    const expectedCommitted =
      (5.1 - expectedRouting) * COMMITTED_CAPACITY_DISCOUNT;
    expect(result.leverSavings["committed-capacity"]).toBeCloseTo(expectedCommitted, 9);
    expect(result.optimizedMonthlyCost).toBeCloseTo(5.1 - expectedRouting - expectedCommitted, 9);
    expect(result.monthlySavings).toBeCloseTo(280 - result.optimizedMonthlyCost, 9);
    expectBooksBalance(result);
  });

  it("reports an already-efficient line honestly and keeps only capacity savings", () => {
    const input = line({
      provider: "mistral",
      modelId: "mistral-5-nano",
      taskType: "chat",
      qualityRequirement: "cheapest",
    });
    const result = analyzeLine(input);
    expect(result.recommendedModelId).toBe("mistral-5-nano");
    expect(result.leverSavings.downgrade).toBe(0);
    expect(result.leverSavings.caching).toBe(0);
    expect(result.leverSavings.batch).toBe(0);
    expect(result.leverSavings.routing).toBe(0);
    expect(result.recommendedStandardMonthlyCost).toBeCloseTo(2.55, 9);
    expect(result.leverSavings["committed-capacity"]).toBeCloseTo(0.51, 9);
    expect(result.optimizedMonthlyCost).toBeCloseTo(2.04, 9);
    expect(result.reason).toContain("already on the cheapest model");
    expectBooksBalance(result);
  });

  it("flags a quality mismatch and keeps the ledger honest when an upgrade is needed", () => {
    const input = line({
      modelId: "gpt-6-luna",
      qualityRequirement: "must-stay-frontier",
    });
    const result = analyzeLine(input);
    expect(result.qualityMismatch).toBe(true);
    expect(result.recommendedModelId).toBe("gemini-4-neon");
    // Current $3.50/mo, qualifying model $105/mo: the downgrade lever is negative.
    expect(result.currentMonthlyCost).toBeCloseTo(3.5, 9);
    expect(result.leverSavings.downgrade).toBeCloseTo(-101.5, 9);
    expect(result.optimizedMonthlyCost).toBeCloseTo(84, 9);
    expect(result.monthlySavings).toBeCloseTo(-80.5, 9);
    expectBooksBalance(result);
  });

  it("never double-counts across the whole catalog and every task/lever combination", () => {
    let checked = 0;
    for (const model of MODELS) {
      for (const taskType of TASK_TYPES) {
        for (const qualityRequirement of QUALITY_REQUIREMENTS) {
          for (const repeatedPrefixShare of [0, 0.6]) {
            for (const batchEligibleShare of [0, 0.5]) {
              const input = line({
                id: `${model.id}-${taskType}-${qualityRequirement}`,
                provider: model.provider,
                modelId: model.id,
                requestsPerMonth: 12_345,
                inputTokensPerRequest: 1_500,
                outputTokensPerRequest: 450,
                taskType,
                qualityRequirement,
                repeatedPrefixShare,
                batchEligibleShare,
              });
              const result = analyzeLine(input);
              const leverSum = LEVER_IDS.reduce(
                (sum, id) => sum + result.leverSavings[id],
                0,
              );
              expect(Math.abs(leverSum - (result.currentMonthlyCost - result.optimizedMonthlyCost))).toBeLessThan(1e-7);
              expect(result.optimizedMonthlyCost).toBeGreaterThanOrEqual(-1e-9);
              expect(result.leverSavings.caching).toBeGreaterThanOrEqual(-1e-9);
              expect(result.leverSavings.batch).toBeGreaterThanOrEqual(-1e-9);
              expect(result.leverSavings.routing).toBeGreaterThanOrEqual(-1e-9);
              expect(result.leverSavings["committed-capacity"]).toBeGreaterThanOrEqual(-1e-9);
              if (result.routedModelId) {
                const routed = getModel(result.routedModelId);
                expect(routed.modelClass).toBe("small");
                expect(result.routedModelId).not.toBe(result.recommendedModelId);
                expect(qualityRequirement).not.toBe("must-stay-frontier");
              }
              checked += 1;
            }
          }
        }
      }
    }
    expect(checked).toBe(MODELS.length * TASK_TYPES.length * QUALITY_REQUIREMENTS.length * 4);
  });
});

describe("workload roll-up", () => {
  it("sums line results into totals, annual savings and lever totals", () => {
    const lines: WorkloadLine[] = [
      line(),
      line({
        id: "line-2",
        provider: "openai",
        modelId: "gpt-6-luna",
        taskType: "classification",
        qualityRequirement: "good-enough",
        requestsPerMonth: 200_000,
        inputTokensPerRequest: 1_200,
        outputTokensPerRequest: 100,
        repeatedPrefixShare: 0.5,
        batchEligibleShare: 1,
      }),
    ];
    const report = analyzeWorkload({ lines });
    expect(report.engineVersion).toBe(ENGINE_VERSION);
    expect(report.lines).toHaveLength(2);

    const current = report.lines.reduce((s, l) => s + l.currentMonthlyCost, 0);
    const optimized = report.lines.reduce((s, l) => s + l.optimizedMonthlyCost, 0);
    expect(report.totals.currentMonthlyCost).toBeCloseTo(current, 9);
    expect(report.totals.optimizedMonthlyCost).toBeCloseTo(optimized, 9);
    expect(report.totals.monthlySavings).toBeCloseTo(current - optimized, 9);
    expect(report.totals.annualSavings).toBeCloseTo((current - optimized) * 12, 9);
    expect(report.totals.savingsRate).toBeCloseTo((current - optimized) / current, 9);

    for (const id of LEVER_IDS) {
      const sum = report.lines.reduce((s, l) => s + l.leverSavings[id], 0);
      expect(report.leverTotals[id]).toBeCloseTo(sum, 9);
    }
    const leverSum = LEVER_IDS.reduce((s, id) => s + report.leverTotals[id], 0);
    expect(leverSum).toBeCloseTo(report.totals.monthlySavings, 9);
    expect(report.assumptions.routingEasyShare).toBe(0.3);
    expect(report.assumptions.committedCapacityDiscount).toBe(0.2);
    expect(report.assumptions.leverOrder).toEqual(LEVER_IDS);
  });
});
