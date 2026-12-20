import type {
  ModelClass,
  ModelSpec,
  Provider,
  QualityRequirement,
  QualityTier,
  TaskType,
} from "../catalog/types";

/** One workload line exactly as the user enters it. Shares are 0..1. */
export interface WorkloadLine {
  id: string;
  provider: Provider;
  modelId: string;
  requestsPerMonth: number;
  inputTokensPerRequest: number;
  outputTokensPerRequest: number;
  taskType: TaskType;
  qualityRequirement: QualityRequirement;
  /** Share of input tokens that is a repeated prefix (system prompt, shared context). */
  repeatedPrefixShare: number;
  /** Share of requests that can wait up to 24 hours (batch-eligible). */
  batchEligibleShare: number;
}

export interface Workload {
  lines: WorkloadLine[];
}

/**
 * Lever order is fixed and part of the engine contract: each lever is applied
 * to the cost left over by the previous one, so savings are never counted twice.
 */
export const LEVER_IDS = [
  "downgrade",
  "caching",
  "batch",
  "routing",
  "committed-capacity",
] as const;

export type LeverId = (typeof LEVER_IDS)[number];

export const LEVER_LABELS: Record<LeverId, string> = {
  downgrade: "Model downgrade",
  caching: "Prompt caching",
  batch: "Batch pricing",
  routing: "Smart routing",
  "committed-capacity": "Meterline committed capacity",
};

export const LEVER_DESCRIPTIONS: Record<LeverId, string> = {
  downgrade:
    "Move to the cheapest model that still meets your quality bar for the task.",
  caching:
    "Bill the repeated prefix share at the model's cache-read price instead of full input price.",
  batch:
    "Bill the share of requests that can wait at the provider's batch rates.",
  routing:
    "Send an assumed share of easy requests to a small model, keeping the rest on the primary model.",
  "committed-capacity":
    "Apply Meterline's flat 20% committed-use discount to the remaining list-price bill.",
};

export interface ModelOption {
  modelId: string;
  provider: Provider;
  name: string;
  modelClass: ModelClass;
  /** Capability tier of this model for the line's task type. */
  qualityTier: QualityTier;
  /** Standard monthly cost for this line with no levers applied. */
  monthlyCost: number;
  costPerRequest: number;
  isCurrent: boolean;
  isRecommended: boolean;
  /** One-sentence trade-off versus the recommended option. */
  tradeoff: string;
}

export interface LineResult {
  lineId: string;
  input: WorkloadLine;
  currentModelId: string;
  currentModelName: string;
  currentProvider: Provider;
  recommendedModelId: string;
  recommendedModelName: string;
  recommendedProvider: Provider;
  /** Baseline spend on the current model at standard list prices. */
  currentMonthlyCost: number;
  /** Spend after the downgrade lever only (before caching/batch/routing/capacity). */
  recommendedStandardMonthlyCost: number;
  /** Spend after all levers. */
  optimizedMonthlyCost: number;
  monthlySavings: number;
  annualSavings: number;
  /** Share of baseline saved, e.g. 0.42 for 42%. */
  savingsRate: number;
  /** Marginal savings attributed to each lever in LEVER_IDS order. */
  leverSavings: Record<LeverId, number>;
  /** Small model that receives easy routed requests, if routing applies. */
  routedModelId: string | null;
  topOptions: ModelOption[];
  /** One-sentence explanation of the recommended change. */
  reason: string;
  /** True when the current model does not meet the stated quality requirement. */
  qualityMismatch: boolean;
}

export interface EngineAssumptions {
  leverOrder: readonly LeverId[];
  /** Share of requests assumed "easy" enough to route to a small model. */
  routingEasyShare: number;
  /** Flat Meterline committed-capacity discount applied to remaining spend. */
  committedCapacityDiscount: number;
  routingEnabledFor: readonly QualityRequirement[];
  cacheWrites: string;
  batchRules: string;
}

export interface ReportTotals {
  currentMonthlyCost: number;
  optimizedMonthlyCost: number;
  monthlySavings: number;
  annualSavings: number;
  savingsRate: number;
}

export interface ReportResult {
  engineVersion: string;
  lines: LineResult[];
  totals: ReportTotals;
  /** Sum of each lever's marginal savings across all lines. */
  leverTotals: Record<LeverId, number>;
  assumptions: EngineAssumptions;
}
