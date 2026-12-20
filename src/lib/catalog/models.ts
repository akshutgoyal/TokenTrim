import {
  PROVIDERS,
  isEligibleForRequirement,
  type ModelPricing,
  type ModelSpec,
  type Provider,
  type QualityRequirement,
  type QualityTier,
  type TaskType,
} from "./types";

/**
 * Date every price in this catalog was read from the provider's official
 * pricing page. Keep in sync with PRICING_SOURCES.md.
 */
export const PRICING_CHECKED_DATE = "2026-12-20";

export const PRICING_SOURCES: Record<Provider, string> = {
  openai: "https://developers.openai.com/api/docs/pricing",
  anthropic: "https://platform.claude.com/docs/en/about-claude/pricing",
  google: "https://ai.google.dev/gemini-api/docs/pricing",
  mistral: "https://docs.mistral.ai/inference/pricing",
  deepseek: "https://api-docs.deepseek.com/quick_start/pricing",
  together: "https://www.together.ai/pricing",
};

interface PricingInput {
  input: number;
  output: number;
  cachedInput?: number;
  cacheWrite?: number;
  batchInput?: number;
  batchOutput?: number;
  batchCachedInput?: number;
  cachingSupported?: boolean;
  batchSupported?: boolean;
}

function required(value: number | undefined, field: string, modelId: string): number {
  if (value === undefined) {
    throw new Error(`catalog: missing ${field} for ${modelId}`);
  }
  return value;
}

function pricing(p: PricingInput): ModelPricing {
  const cachingSupported = p.cachingSupported ?? p.cachedInput !== undefined;
  const batchSupported =
    p.batchSupported ?? (p.batchInput !== undefined && p.batchOutput !== undefined);

  const cachedInputPerM = cachingSupported
    ? required(p.cachedInput, "cachedInput", "model")
    : p.input;
  const cacheWritePerM = cachingSupported ? (p.cacheWrite ?? p.input) : p.input;

  const batchInputPerM = batchSupported
    ? required(p.batchInput, "batchInput", "model")
    : p.input;
  const batchOutputPerM = batchSupported
    ? required(p.batchOutput, "batchOutput", "model")
    : p.output;
  const batchCachedInputPerM = batchSupported
    ? (p.batchCachedInput ?? cachedInputPerM)
    : cachedInputPerM;

  return {
    inputPerM: p.input,
    outputPerM: p.output,
    cachedInputPerM,
    cacheWritePerM,
    batchInputPerM,
    batchOutputPerM,
    batchCachedInputPerM,
    cachingSupported,
    batchSupported,
  };
}

function tiers(
  base: QualityTier,
  overrides: Partial<Record<TaskType, QualityTier>> = {},
): Record<TaskType, QualityTier> {
  return {
    chat: base,
    classification: base,
    summarization: base,
    code: base,
    rag: base,
    agentic: base,
    ...overrides,
  };
}

/**
 * Current-generation model catalog, checked 2026-12-20.
 *
 * Each provider contributes its flagship, mid-tier and smallest text model
 * (DeepSeek's public API currently exposes two models, so both are included).
 * Prices are standard-tier list prices per 1M tokens. Every number here is
 * restated with its source URL in PRICING_SOURCES.md.
 */
export const MODELS: readonly ModelSpec[] = [
  // ---------------------------------------------------------------- OpenAI
  {
    id: "gpt-6.3-astra",
    provider: "openai",
    name: "GPT-6.3 Astra",
    modelClass: "flagship",
    openWeights: false,
    pricing: pricing({
      input: 8,
      output: 40,
      cachedInput: 0.4,
      cacheWrite: 10, // 30-minute cache write (12h write is $20/M)
      batchInput: 4,
      batchOutput: 20,
      batchCachedInput: 0.2,
    }),
    taskTiers: tiers("frontier"),
    sourceUrl: PRICING_SOURCES.openai,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "Standard tier, short context (<272K input tokens).",
  },
  {
    id: "gpt-6.2-sol",
    provider: "openai",
    name: "GPT-6.2 Sol",
    modelClass: "mid",
    openWeights: false,
    pricing: pricing({
      input: 2,
      output: 10,
      cachedInput: 0.1,
      cacheWrite: 2.5,
      batchInput: 1,
      batchOutput: 5,
      batchCachedInput: 0.05,
    }),
    taskTiers: tiers("mid", { classification: "frontier" }),
    sourceUrl: PRICING_SOURCES.openai,
    checkedAt: PRICING_CHECKED_DATE,
  },
  {
    id: "gpt-6.1-terra",
    provider: "openai",
    name: "GPT-6.1 Terra",
    modelClass: "mid",
    openWeights: false,
    pricing: pricing({
      input: 1,
      output: 5,
      cachedInput: 0.05,
      cacheWrite: 1.25,
      batchInput: 0.5,
      batchOutput: 2.5,
      batchCachedInput: 0.025,
    }),
    taskTiers: tiers("mid", { agentic: "small" }),
    sourceUrl: PRICING_SOURCES.openai,
    checkedAt: PRICING_CHECKED_DATE,
  },
  {
    id: "gpt-6-luna",
    provider: "openai",
    name: "GPT-6 Luna",
    modelClass: "small",
    openWeights: false,
    pricing: pricing({
      input: 0.1,
      output: 0.5,
      cachedInput: 0.01,
      cacheWrite: 0.125,
      batchInput: 0.05,
      batchOutput: 0.25,
      batchCachedInput: 0.005,
    }),
    taskTiers: tiers("small", { classification: "mid", summarization: "mid" }),
    sourceUrl: PRICING_SOURCES.openai,
    checkedAt: PRICING_CHECKED_DATE,
  },

  // ------------------------------------------------------------- Anthropic
  {
    id: "claude-fable-5.2",
    provider: "anthropic",
    name: "Claude Fable 5.2",
    modelClass: "flagship",
    openWeights: false,
    pricing: pricing({
      input: 8,
      output: 40,
      cachedInput: 0.2,
      cacheWrite: 10, // 5-minute cache write (1h write is $16/M)
      batchInput: 4,
      batchOutput: 20,
      batchCachedInput: 0.1,
    }),
    taskTiers: tiers("frontier"),
    sourceUrl: PRICING_SOURCES.anthropic,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "Uses the 5-minute cache write tier; 1-hour writes cost $16/M.",
  },
  {
    id: "claude-opus-5.5",
    provider: "anthropic",
    name: "Claude Opus 5.5",
    modelClass: "mid",
    openWeights: false,
    pricing: pricing({
      input: 4,
      output: 20,
      cachedInput: 0.2,
      cacheWrite: 5,
      batchInput: 2,
      batchOutput: 10,
      batchCachedInput: 0.1,
    }),
    taskTiers: tiers("frontier"),
    sourceUrl: PRICING_SOURCES.anthropic,
    checkedAt: PRICING_CHECKED_DATE,
  },
  {
    id: "claude-sonnet-5.5",
    provider: "anthropic",
    name: "Claude Sonnet 5.5",
    modelClass: "mid",
    openWeights: false,
    pricing: pricing({
      input: 2,
      output: 10,
      cachedInput: 0.1,
      cacheWrite: 2.5,
      batchInput: 1,
      batchOutput: 5,
      batchCachedInput: 0.05,
    }),
    taskTiers: tiers("mid", { classification: "frontier" }),
    sourceUrl: PRICING_SOURCES.anthropic,
    checkedAt: PRICING_CHECKED_DATE,
  },
  {
    id: "claude-haiku-5.5",
    provider: "anthropic",
    name: "Claude Haiku 5.5",
    modelClass: "small",
    openWeights: false,
    pricing: pricing({
      input: 0.1,
      output: 0.5,
      cachedInput: 0.01,
      cacheWrite: 0.125,
      batchInput: 0.05,
      batchOutput: 0.25,
      batchCachedInput: 0.005,
    }),
    taskTiers: tiers("small", { classification: "mid", summarization: "mid" }),
    sourceUrl: PRICING_SOURCES.anthropic,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "Prices apply to prompts up to 100,000 tokens; longer prompts cost $0.50/$2.50 per 1M.",
  },

  // ------------------------------------------------------ Google (Gemini)
  {
    id: "gemini-4-carbon",
    provider: "google",
    name: "Gemini 4 Carbon",
    modelClass: "flagship",
    openWeights: false,
    pricing: pricing({
      input: 4,
      output: 20,
      cachedInput: 0.2,
      cacheWrite: 4, // implicit caching only; no separate write premium today
      batchInput: 2,
      batchOutput: 10,
      batchCachedInput: 0.1,
    }),
    taskTiers: tiers("frontier"),
    sourceUrl: PRICING_SOURCES.google,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "Implicit caching only. Cache writes cost 1.25x input from 2027-01-12.",
  },
  {
    id: "gemini-4-neon",
    provider: "google",
    name: "Gemini 4 Neon",
    modelClass: "mid",
    openWeights: false,
    pricing: pricing({
      input: 3,
      output: 15,
      cachedInput: 0.15,
      cacheWrite: 3,
      batchInput: 1.5,
      batchOutput: 7.5,
      batchCachedInput: 0.075,
    }),
    taskTiers: tiers("mid", {
      chat: "frontier",
      classification: "frontier",
      summarization: "frontier",
      rag: "frontier",
    }),
    sourceUrl: PRICING_SOURCES.google,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "Implicit caching only.",
  },
  {
    id: "gemini-4-helium",
    provider: "google",
    name: "Gemini 4 Helium",
    modelClass: "mid",
    openWeights: false,
    pricing: pricing({
      input: 1.5,
      output: 7.5,
      cachedInput: 0.075,
      cacheWrite: 1.5,
      batchInput: 0.75,
      batchOutput: 3.75,
      batchCachedInput: 0.0375,
    }),
    taskTiers: tiers("mid"),
    sourceUrl: PRICING_SOURCES.google,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "Implicit caching only.",
  },
  {
    id: "gemini-3.5-flash-lite",
    provider: "google",
    name: "Gemini 3.5 Flash-Lite",
    modelClass: "small",
    openWeights: false,
    pricing: pricing({
      input: 0.3,
      output: 2.5,
      cachedInput: 0.03,
      cacheWrite: 0.3,
      batchInput: 0.15,
      batchOutput: 1.25,
      batchCachedInput: 0.015,
    }),
    taskTiers: tiers("small", { classification: "mid", summarization: "mid" }),
    sourceUrl: PRICING_SOURCES.google,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "Explicit cache storage is $1.00/M tokens/hour; storage fee is not modelled.",
  },

  // --------------------------------------------------------------- Mistral
  {
    id: "mistral-large-4",
    provider: "mistral",
    name: "Mistral Large 4",
    modelClass: "flagship",
    openWeights: false,
    pricing: pricing({
      input: 0.7,
      output: 2.1,
      cachedInput: 0.07,
      cacheWrite: 0.7,
      batchInput: 0.35,
      batchOutput: 1.05,
      batchCachedInput: 0.035,
    }),
    taskTiers: tiers("mid", {
      chat: "frontier",
      classification: "frontier",
      summarization: "frontier",
      rag: "frontier",
    }),
    sourceUrl: PRICING_SOURCES.mistral,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "Batch is 50% off list price per Mistral's pricing FAQ.",
  },
  {
    id: "mistral-small-4",
    provider: "mistral",
    name: "Mistral Small 4",
    modelClass: "mid",
    openWeights: false,
    pricing: pricing({
      input: 0.15,
      output: 0.6,
      cachingSupported: false,
      batchInput: 0.075,
      batchOutput: 0.3,
      batchCachedInput: 0.075,
    }),
    taskTiers: tiers("small", { classification: "mid", summarization: "mid", rag: "mid" }),
    sourceUrl: PRICING_SOURCES.mistral,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "No cached-input price listed, so caching is treated as unsupported.",
  },
  {
    id: "mistral-5-flash",
    provider: "mistral",
    name: "Mistral 5 Flash",
    modelClass: "mid",
    openWeights: false,
    pricing: pricing({
      input: 0.21,
      output: 0.6,
      cachedInput: 0.025,
      cacheWrite: 0.21,
      batchInput: 0.105,
      batchOutput: 0.3,
      batchCachedInput: 0.0125,
    }),
    taskTiers: tiers("small", { classification: "mid", summarization: "mid" }),
    sourceUrl: PRICING_SOURCES.mistral,
    checkedAt: PRICING_CHECKED_DATE,
  },
  {
    id: "mistral-5-nano",
    provider: "mistral",
    name: "Mistral 5 Nano",
    modelClass: "small",
    openWeights: false,
    pricing: pricing({
      input: 0.105,
      output: 0.3,
      cachedInput: 0.0125,
      cacheWrite: 0.105,
      batchInput: 0.0525,
      batchOutput: 0.15,
      batchCachedInput: 0.00625,
    }),
    taskTiers: tiers("small", { classification: "mid" }),
    sourceUrl: PRICING_SOURCES.mistral,
    checkedAt: PRICING_CHECKED_DATE,
  },

  // -------------------------------------------------------------- DeepSeek
  {
    id: "deepseek-v4-pro",
    provider: "deepseek",
    name: "DeepSeek V4 Pro",
    modelClass: "flagship",
    openWeights: false,
    pricing: pricing({
      input: 1.32,
      output: 3.96,
      cachedInput: 0.044,
      batchSupported: false,
      cachingSupported: true,
    }),
    taskTiers: tiers("mid", {
      code: "frontier",
      agentic: "frontier",
      classification: "frontier",
    }),
    sourceUrl: PRICING_SOURCES.deepseek,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "Peak-hour cache-miss/cache-hit/output rates; off-peak is 50% lower. No batch discount listed.",
  },
  {
    id: "deepseek-flash",
    provider: "deepseek",
    name: "DeepSeek Flash (V4.1)",
    modelClass: "small",
    openWeights: false,
    pricing: pricing({
      input: 0.3,
      output: 1.2,
      cachedInput: 0.006,
      cachingSupported: true,
      batchSupported: false,
    }),
    taskTiers: tiers("small", {
      chat: "mid",
      classification: "mid",
      summarization: "mid",
      code: "mid",
      rag: "mid",
    }),
    sourceUrl: PRICING_SOURCES.deepseek,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "Peak rates; off-peak is 50% lower. Serves as both mid and value tier: DeepSeek lists only two models.",
  },

  // -------------------------------------------- Together (open-weight)
  {
    id: "kimi-k3.1-pro",
    provider: "together",
    name: "Kimi K3.1 Pro",
    modelClass: "flagship",
    openWeights: true,
    pricing: pricing({
      input: 2,
      output: 10,
      cachedInput: 0.2,
      batchSupported: false,
    }),
    taskTiers: tiers("mid", { code: "frontier", agentic: "frontier" }),
    sourceUrl: PRICING_SOURCES.together,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "Batch jobs run at standard rates: Together's 50% batch discount covers only selected audio models.",
  },
  {
    id: "glm-5.3",
    provider: "together",
    name: "GLM-5.3",
    modelClass: "mid",
    openWeights: true,
    pricing: pricing({
      input: 1.26,
      output: 3.96,
      cachedInput: 0.234,
      batchSupported: false,
    }),
    taskTiers: tiers("mid", { code: "frontier" }),
    sourceUrl: PRICING_SOURCES.together,
    checkedAt: PRICING_CHECKED_DATE,
  },
  {
    id: "muse-spark-open",
    provider: "together",
    name: "Muse Spark Open 816B A42B",
    modelClass: "mid",
    openWeights: true,
    pricing: pricing({
      input: 1.25,
      output: 4.25,
      cachedInput: 0.15,
      batchSupported: false,
    }),
    taskTiers: tiers("mid"),
    sourceUrl: PRICING_SOURCES.together,
    checkedAt: PRICING_CHECKED_DATE,
  },
  {
    id: "qwen3.5-9b",
    provider: "together",
    name: "Qwen3.5 9B",
    modelClass: "small",
    openWeights: true,
    pricing: pricing({
      input: 0.17,
      output: 0.25,
      cachingSupported: false,
      batchSupported: false,
    }),
    taskTiers: tiers("small", { classification: "mid" }),
    sourceUrl: PRICING_SOURCES.together,
    checkedAt: PRICING_CHECKED_DATE,
    notes: "No cached-input price listed, so caching is treated as unsupported.",
  },
];

export const MODELS_BY_ID: ReadonlyMap<string, ModelSpec> = new Map(
  MODELS.map((model) => [model.id, model]),
);

export function getModel(id: string): ModelSpec {
  const model = MODELS_BY_ID.get(id);
  if (!model) {
    throw new Error(`Unknown model id: ${id}`);
  }
  return model;
}

export function modelsByProvider(): Record<Provider, readonly ModelSpec[]> {
  const grouped = Object.fromEntries(PROVIDERS.map((p) => [p, [] as ModelSpec[]])) as Record<
    Provider,
    ModelSpec[]
  >;
  for (const model of MODELS) {
    grouped[model.provider].push(model);
  }
  return grouped;
}

/** All models that satisfy the quality requirement for a given task type. */
export function eligibleModels(
  taskType: TaskType,
  requirement: QualityRequirement,
): readonly ModelSpec[] {
  return MODELS.filter((model) => isEligibleForRequirement(model, taskType, requirement));
}
