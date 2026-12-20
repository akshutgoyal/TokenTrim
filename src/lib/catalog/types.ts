/**
 * Shared domain types for the TokenTrim model catalog.
 *
 * Every price is USD per 1M tokens and is traced to an official pricing page
 * recorded in PRICING_SOURCES.md at the repo root.
 */

export const PROVIDERS = [
  "openai",
  "anthropic",
  "google",
  "mistral",
  "deepseek",
  "together",
] as const;

export type Provider = (typeof PROVIDERS)[number];

export const PROVIDER_LABELS: Record<Provider, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google (Gemini)",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  together: "Together AI (open-weight)",
};

/** Task types a workload line can be classified under. */
export const TASK_TYPES = [
  "chat",
  "classification",
  "summarization",
  "code",
  "rag",
  "agentic",
] as const;

export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  chat: "Chat assistant",
  classification: "Classification / extraction",
  summarization: "Summarisation",
  code: "Code generation",
  rag: "RAG / Q&A",
  agentic: "Agentic / multi-step",
};

/** Capability tier for a specific task type, backed by MODEL_TIERS.md. */
export const QUALITY_TIERS = ["frontier", "mid", "small"] as const;
export type QualityTier = (typeof QUALITY_TIERS)[number];

/** Lower rank = higher capability. Frontier is rank 1. */
export const QUALITY_TIER_RANK: Record<QualityTier, number> = {
  frontier: 1,
  mid: 2,
  small: 3,
};

export const QUALITY_TIER_LABELS: Record<QualityTier, string> = {
  frontier: "Frontier",
  mid: "Mid-tier",
  small: "Small",
};

/** What the user told us about quality needs for a workload line. */
export const QUALITY_REQUIREMENTS = [
  "must-stay-frontier",
  "good-enough",
  "cheapest",
] as const;
export type QualityRequirement = (typeof QUALITY_REQUIREMENTS)[number];

export const QUALITY_REQUIREMENT_LABELS: Record<QualityRequirement, string> = {
  "must-stay-frontier": "Must stay frontier",
  "good-enough": "Good enough is fine",
  cheapest: "Cheapest that works",
};

/**
 * Highest capability rank (numerically lowest value) a model may have and
 * still satisfy each requirement. Frontier-only = 1, mid or better = 2,
 * anything (including small) = 3.
 */
export const MAX_QUALITY_RANK: Record<QualityRequirement, number> = {
  "must-stay-frontier": QUALITY_TIER_RANK.frontier,
  "good-enough": QUALITY_TIER_RANK.mid,
  cheapest: QUALITY_TIER_RANK.small,
};

/** Where the model sits in its provider's lineup. */
export const MODEL_CLASSES = ["flagship", "mid", "small"] as const;
export type ModelClass = (typeof MODEL_CLASSES)[number];

export const MODEL_CLASS_LABELS: Record<ModelClass, string> = {
  flagship: "Flagship",
  mid: "Mid-tier",
  small: "Smallest",
};

export interface ModelPricing {
  /** Standard, short-context input price per 1M tokens. */
  inputPerM: number;
  /** Standard output price per 1M tokens. */
  outputPerM: number;
  /** Price per 1M tokens read from the prompt cache. Equals input if no caching. */
  cachedInputPerM: number;
  /** Price per 1M tokens written to the cache (standard TTL). Equals input if none. */
  cacheWritePerM: number;
  /** Batch API input price per 1M tokens. Equals standard input if no batch discount. */
  batchInputPerM: number;
  /** Batch API output price per 1M tokens. Equals standard output if no batch discount. */
  batchOutputPerM: number;
  /** Batch API cached-input price per 1M tokens. */
  batchCachedInputPerM: number;
  cachingSupported: boolean;
  batchSupported: boolean;
}

export interface ModelSpec {
  /** Stable unique model identifier (matches the provider's API model name where possible). */
  id: string;
  provider: Provider;
  /** Human-friendly model name. */
  name: string;
  modelClass: ModelClass;
  openWeights: boolean;
  pricing: ModelPricing;
  /** Quality tier this model achieves for each task type. Documented in MODEL_TIERS.md. */
  taskTiers: Record<TaskType, QualityTier>;
  /** Official pricing page this model's prices were read from. */
  sourceUrl: string;
  /** Date the price was checked, ISO YYYY-MM-DD. */
  checkedAt: string;
  notes?: string;
}

/** A model is eligible for a line if its tier for that task meets the requirement. */
export function isEligibleForRequirement(
  model: ModelSpec,
  taskType: TaskType,
  requirement: QualityRequirement,
): boolean {
  return (
    QUALITY_TIER_RANK[model.taskTiers[taskType]] <=
    MAX_QUALITY_RANK[requirement]
  );
}
