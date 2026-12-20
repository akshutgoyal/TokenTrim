import { MODELS, eligibleModels, getModel } from "../catalog/models";
import {
  QUALITY_REQUIREMENT_LABELS,
  QUALITY_TIER_RANK,
  TASK_TYPE_LABELS,
  isEligibleForRequirement,
  type ModelSpec,
  type QualityRequirement,
  type TaskType,
} from "../catalog/types";
import {
  monthlyCostAfterCaching,
  monthlyCostAfterCachingAndBatch,
  standardCostPerRequest,
  standardMonthlyCost,
} from "./cost";
import {
  LEVER_IDS,
  LEVER_LABELS,
  type EngineAssumptions,
  type LeverId,
  type LineResult,
  type ModelOption,
  type ReportResult,
  type Workload,
  type WorkloadLine,
} from "./types";

export const ENGINE_VERSION = "1.0.0";

/**
 * Assumed share of requests that are "easy" enough to be routed to a small
 * model. 30% is a deliberately conservative mid-point of commonly reported
 * routing shares (20-50%), leaving 70% on the primary model.
 */
export const ROUTING_EASY_SHARE = 0.3;

/** Flat Meterline committed-use discount applied to the remaining bill. */
export const COMMITTED_CAPACITY_DISCOUNT = 0.2;

/**
 * Routing is disabled for "must stay frontier" lines: those users have told
 * us they do not accept a small model for any share of traffic.
 */
export const ROUTING_ENABLED_FOR: readonly QualityRequirement[] = [
  "good-enough",
  "cheapest",
];

export const ENGINE_ASSUMPTIONS: EngineAssumptions = {
  leverOrder: LEVER_IDS,
  routingEasyShare: ROUTING_EASY_SHARE,
  committedCapacityDiscount: COMMITTED_CAPACITY_DISCOUNT,
  routingEnabledFor: ROUTING_ENABLED_FOR,
  cacheWrites:
    "Cache-write premiums are amortised to zero: each repeated prefix is assumed to be written once and read across the month's requests.",
  batchRules:
    "Batch pricing is applied only where the provider publishes a batch discount for that model; DeepSeek and Together chat models have none.",
};

function usd(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 100) return `$${Math.round(value).toLocaleString("en-US")}`;
  return `$${value.toFixed(2)}`;
}

function tierWord(model: ModelSpec, taskType: TaskType): string {
  const tier = model.taskTiers[taskType];
  if (tier === "frontier") return "frontier";
  if (tier === "mid") return "mid";
  return "small";
}

/**
 * Eligible models for a line, cheapest first (standard monthly cost).
 * Ties break toward the higher capability tier, then provider and model id,
 * so ordering is fully deterministic.
 */
export function rankModelOptions(line: WorkloadLine): ModelSpec[] {
  const eligible = [...eligibleModels(line.taskType, line.qualityRequirement)];
  const costById = new Map<string, number>();
  for (const model of eligible) {
    costById.set(model.id, standardMonthlyCost(model, line));
  }
  return eligible.sort((a, b) => {
    const costDiff = (costById.get(a.id) ?? 0) - (costById.get(b.id) ?? 0);
    if (Math.abs(costDiff) > 1e-9) return costDiff;
    const tierDiff =
      QUALITY_TIER_RANK[a.taskTiers[line.taskType]] -
      QUALITY_TIER_RANK[b.taskTiers[line.taskType]];
    if (tierDiff !== 0) return tierDiff;
    const providerDiff = a.provider.localeCompare(b.provider);
    if (providerDiff !== 0) return providerDiff;
    return a.id.localeCompare(b.id);
  });
}

function optionTradeoff(
  option: ModelSpec,
  line: WorkloadLine,
  current: ModelSpec,
  recommended: ModelSpec,
  costs: Map<string, number>,
): string {
  const cost = costs.get(option.id) ?? 0;
  const recommendedCost = costs.get(recommended.id) ?? 0;
  const currentCost = costs.get(current.id) ?? standardMonthlyCost(current, line);
  const tier = tierWord(option, line.taskType);
  const task = TASK_TYPE_LABELS[line.taskType].toLowerCase();

  if (option.id === recommended.id && option.id === current.id) {
    return `Current model and cheapest ${tier}-tier fit for ${task}.`;
  }
  if (option.id === recommended.id) {
    if (recommendedCost <= currentCost) {
      const pct =
        currentCost > 0 ? ((currentCost - recommendedCost) / currentCost) * 100 : 0;
      return `Recommended: ${tier}-tier for ${task}, ${pct.toFixed(0)}% cheaper than ${current.name}.`;
    }
    return `Recommended: ${tier}-tier for ${task}; costs ${usd(recommendedCost - currentCost)}/mo more than ${current.name} to meet your quality bar.`;
  }
  if (option.id === current.id) {
    return `Your current model (${tier}-tier): ${usd(cost - recommendedCost)}/mo more than ${recommended.name}.`;
  }
  return `${tier}-tier alternative: ${usd(cost - recommendedCost)}/mo more than ${recommended.name}.`;
}

function buildTopOptions(
  line: WorkloadLine,
  ranked: readonly ModelSpec[],
  current: ModelSpec,
  recommended: ModelSpec,
): ModelOption[] {
  const top = ranked.slice(0, 3);
  const costs = new Map<string, number>();
  for (const model of top) {
    costs.set(model.id, standardMonthlyCost(model, line));
  }
  return top.map((model) => ({
    modelId: model.id,
    provider: model.provider,
    name: model.name,
    modelClass: model.modelClass,
    qualityTier: model.taskTiers[line.taskType],
    monthlyCost: costs.get(model.id) ?? 0,
    costPerRequest: standardCostPerRequest(model, line),
    isCurrent: model.id === current.id,
    isRecommended: model.id === recommended.id,
    tradeoff: optionTradeoff(model, line, current, recommended, costs),
  }));
}

function buildReason(
  line: WorkloadLine,
  current: ModelSpec,
  recommended: ModelSpec,
  leverSavings: Record<LeverId, number>,
  totalSavings: number,
): string {
  const task = TASK_TYPE_LABELS[line.taskType].toLowerCase();
  const requirement = QUALITY_REQUIREMENT_LABELS[line.qualityRequirement].toLowerCase();

  // Biggest non-zero lever after the model choice, used to explain the rest.
  const secondary = LEVER_IDS.filter((id) => id !== "downgrade" && leverSavings[id] > 1e-9).sort(
    (a, b) => leverSavings[b] - leverSavings[a],
  )[0];

  if (current.id === recommended.id) {
    if (totalSavings < 0.01) {
      return `You are already on the cheapest model that meets your "${requirement}" bar for ${task}; no meaningful list-price savings remain.`;
    }
    const leverText = secondary
      ? `${LEVER_LABELS[secondary].toLowerCase()} (${usd(leverSavings[secondary])}/mo)`
      : "no further levers";
    return `You are already on the cheapest model that meets your "${requirement}" bar for ${task}; ${leverText} is your biggest remaining saving.`;
  }

  const tier = tierWord(recommended, line.taskType);
  if (totalSavings < 0) {
    return `Your current model does not meet the "${requirement}" quality bar for ${task}; the cheapest qualifying model is ${recommended.name} (${tier}-tier), which costs more than you pay today.`;
  }
  if (secondary) {
    return `Move from ${current.name} to ${recommended.name}, a ${tier}-tier fit for ${task}, then add ${LEVER_LABELS[secondary].toLowerCase()} and the remaining levers.`;
  }
  return `Move from ${current.name} to ${recommended.name}, the cheapest ${tier}-tier model that meets your "${requirement}" bar for ${task}.`;
}

/** Analyze one workload line: baseline, recommendation, and each lever's marginal saving. */
export function analyzeLine(line: WorkloadLine): LineResult {
  const current = getModel(line.modelId);
  const currentMonthlyCost = standardMonthlyCost(current, line);

  const ranked = rankModelOptions(line);
  const recommended = ranked[0];
  const recommendedStandardMonthlyCost = standardMonthlyCost(recommended, line);

  // 1. Downgrade: move to the recommended model, then price all later levers
  //    against that model so nothing is claimed on a replaced model.
  const downgradeSaving = currentMonthlyCost - recommendedStandardMonthlyCost;

  // 2. Prompt caching on the recommended model.
  const costAfterCaching = monthlyCostAfterCaching(recommended, line);
  const cachingSaving = recommendedStandardMonthlyCost - costAfterCaching;

  // 3. Batch pricing on top of caching (batch-eligible share only).
  const costAfterBatch = monthlyCostAfterCachingAndBatch(recommended, line);
  const batchSaving = costAfterCaching - costAfterBatch;

  // 4. Routing: move ROUTING_EASY_SHARE of requests to the cheapest small
  //    model, keeping the rest on the post-downgrade primary model. The delta
  //    compares post-cache/post-batch costs, so caching and batch savings on
  //    routed traffic are not double-counted.
  let routedModelId: string | null = null;
  let costAfterRouting = costAfterBatch;
  if (ROUTING_ENABLED_FOR.includes(line.qualityRequirement) && costAfterBatch > 0) {
    let bestSmall: { model: ModelSpec; cost: number } | null = null;
    for (const candidate of MODELS) {
      if (candidate.modelClass !== "small" || candidate.id === recommended.id) continue;
      const candidateCost = monthlyCostAfterCachingAndBatch(candidate, line);
      if (candidateCost < costAfterBatch - 1e-9) {
        if (!bestSmall || candidateCost < bestSmall.cost - 1e-12) {
          bestSmall = { model: candidate, cost: candidateCost };
        }
      }
    }
    if (bestSmall) {
      routedModelId = bestSmall.model.id;
      costAfterRouting =
        costAfterBatch - ROUTING_EASY_SHARE * (costAfterBatch - bestSmall.cost);
    }
  }
  const routingSaving = costAfterBatch - costAfterRouting;

  // 5. Meterline committed capacity: flat 20% off whatever is left.
  const committedCapacitySaving = costAfterRouting * COMMITTED_CAPACITY_DISCOUNT;
  const optimizedMonthlyCost = costAfterRouting - committedCapacitySaving;

  const leverSavings: Record<LeverId, number> = {
    downgrade: downgradeSaving,
    caching: cachingSaving,
    batch: batchSaving,
    routing: routingSaving,
    "committed-capacity": committedCapacitySaving,
  };

  const monthlySavings = currentMonthlyCost - optimizedMonthlyCost;
  const qualityMismatch = !isEligibleForRequirement(
    current,
    line.taskType,
    line.qualityRequirement,
  );

  return {
    lineId: line.id,
    input: line,
    currentModelId: current.id,
    currentModelName: current.name,
    currentProvider: current.provider,
    recommendedModelId: recommended.id,
    recommendedModelName: recommended.name,
    recommendedProvider: recommended.provider,
    currentMonthlyCost,
    recommendedStandardMonthlyCost,
    optimizedMonthlyCost,
    monthlySavings,
    annualSavings: monthlySavings * 12,
    savingsRate: currentMonthlyCost > 0 ? monthlySavings / currentMonthlyCost : 0,
    leverSavings,
    routedModelId,
    topOptions: buildTopOptions(line, ranked, current, recommended),
    reason: buildReason(line, current, recommended, leverSavings, monthlySavings),
    qualityMismatch,
  };
}

const EMPTY_LEVER_TOTALS = (): Record<LeverId, number> => ({
  downgrade: 0,
  caching: 0,
  batch: 0,
  routing: 0,
  "committed-capacity": 0,
});

/** Analyze every line and roll the results up into report totals. */
export function analyzeWorkload(workload: Workload): ReportResult {
  const lines = workload.lines.map(analyzeLine);

  const currentMonthlyCost = lines.reduce((sum, l) => sum + l.currentMonthlyCost, 0);
  const optimizedMonthlyCost = lines.reduce((sum, l) => sum + l.optimizedMonthlyCost, 0);
  const monthlySavings = currentMonthlyCost - optimizedMonthlyCost;

  const leverTotals = EMPTY_LEVER_TOTALS();
  for (const line of lines) {
    for (const id of LEVER_IDS) {
      leverTotals[id] += line.leverSavings[id];
    }
  }

  return {
    engineVersion: ENGINE_VERSION,
    lines,
    totals: {
      currentMonthlyCost,
      optimizedMonthlyCost,
      monthlySavings,
      annualSavings: monthlySavings * 12,
      savingsRate: currentMonthlyCost > 0 ? monthlySavings / currentMonthlyCost : 0,
    },
    leverTotals,
    assumptions: ENGINE_ASSUMPTIONS,
  };
}
