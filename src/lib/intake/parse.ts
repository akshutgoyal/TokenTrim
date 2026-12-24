import { MODELS, MODELS_BY_ID } from "../catalog/models";
import {
  intakeResultSchema,
  type IntakeResult,
} from "../schema/intake";
import { MAX_INTAKE_OUTPUT_TOKENS } from "./prompt";

/* ------------------------------------------------------------------ */
/* Cost estimation for the budget guard                                */
/* ------------------------------------------------------------------ */

/**
 * Provider model ids used for intake are not part of the cost-engine catalog,
 * but the budget still needs a defensible price. IsoQuant serves DeepSeek V4.1
 * Flash (latest alias `deepseek-v4.1-flash`, revision 1214) at $0.06 input /
 * $0.39 output per 1M tokens; OpenRouter's slash-prefixed ids use DeepSeek's
 * peak list rates; Bedrock Claude Sonnet 5.6 uses the AWS offer rate card
 * (global inference profile $2/$10, regional endpoints +10% = $2.20/$11).
 */
const PROVIDER_INTAKE_PRICING: Record<
  string,
  { inputPerM: number; outputPerM: number }
> = {
  "deepseek-v4.1-flash": { inputPerM: 0.06, outputPerM: 0.39 },
  "deepseek-v4.1-flash-1214": { inputPerM: 0.06, outputPerM: 0.39 },
  "deepseek-v4.1-flash-1017-fast": { inputPerM: 0.06, outputPerM: 0.39 },
  "deepseek-v4.1-flash-1017": { inputPerM: 0.06, outputPerM: 0.39 },
  "deepseek/deepseek-v4.1-flash": { inputPerM: 0.3, outputPerM: 1.2 },
  "deepseek/deepseek-v4.1-flash-1214": { inputPerM: 0.3, outputPerM: 1.2 },
  "global.anthropic.claude-sonnet-5-6": { inputPerM: 2, outputPerM: 10 },
  "anthropic.claude-sonnet-5-6": { inputPerM: 2.2, outputPerM: 11 },
  "in.anthropic.claude-sonnet-5-6": { inputPerM: 2.2, outputPerM: 11 },
  "apac.anthropic.claude-sonnet-5-6": { inputPerM: 2.2, outputPerM: 11 },
  "us.anthropic.claude-sonnet-5-6": { inputPerM: 2.2, outputPerM: 11 },
  "eu.anthropic.claude-sonnet-5-6": { inputPerM: 2.2, outputPerM: 11 },
};

/**
 * Highest published per-token rates the budget guard knows about. An intake
 * model outside the price table reserves at this ceiling so configuring a
 * custom or more expensive model can never under-reserve the daily cap.
 */
const MAX_KNOWN_INTAKE_PRICING = {
  inputPerM: Math.max(
    ...MODELS.map((model) => model.pricing.inputPerM),
    ...Object.values(PROVIDER_INTAKE_PRICING).map((pricing) => pricing.inputPerM),
  ),
  outputPerM: Math.max(
    ...MODELS.map((model) => model.pricing.outputPerM),
    ...Object.values(PROVIDER_INTAKE_PRICING).map((pricing) => pricing.outputPerM),
  ),
};

/**
 * AWS Bedrock accepts inference-profile and foundation-model ARNs as model
 * identifiers. Pricing is keyed by model id, so unwrap those ARNs to their
 * trailing identifier before lookup. Unknown ARN kinds (e.g. application
 * inference profiles) stay unpriced and reserve at the conservative ceiling.
 */
function canonicalModelId(modelId: string): string {
  const trimmed = modelId.trim();
  const match =
    /^arn:aws[a-z-]*:bedrock:[^:]*:[^:]*:(?:inference-profile|foundation-model)\/(.+)$/.exec(
      trimmed,
    );
  return match ? match[1] : trimmed;
}

function intakePricing(
  modelId: string,
): { inputPerM: number; outputPerM: number } | null {
  const trimmed = modelId.trim();
  const canonical = canonicalModelId(trimmed);
  for (const id of canonical === trimmed ? [trimmed] : [trimmed, canonical]) {
    const catalogModel = MODELS_BY_ID.get(id);
    if (catalogModel) {
      return {
        inputPerM: catalogModel.pricing.inputPerM,
        outputPerM: catalogModel.pricing.outputPerM,
      };
    }
    const providerPricing = PROVIDER_INTAKE_PRICING[id];
    if (providerPricing) return providerPricing;
  }
  return null;
}

/**
 * Conservative worst-case cost of one intake call: assumes ~3 characters per
 * token for input, adds framing overhead, and reserves the full output cap at
 * the model's known rates. An unpriced model reserves at the highest known
 * rate across the catalog and intake providers rather than a small flat
 * constant, so an expensive custom model cannot slip under the $5/day cap.
 */
export function estimateWorstCaseUsd(
  systemPromptChars: number,
  descriptionChars: number,
  modelId: string,
  maxOutputTokens: number = MAX_INTAKE_OUTPUT_TOKENS,
): number {
  const pricing = intakePricing(modelId) ?? MAX_KNOWN_INTAKE_PRICING;
  const inputTokens = Math.ceil((systemPromptChars + descriptionChars) / 3) + 120;
  const cost =
    (inputTokens * pricing.inputPerM +
      maxOutputTokens * pricing.outputPerM) /
    1_000_000;
  return cost;
}

/**
 * Actual cost from provider-reported usage. Returns null when the model is
 * outside the known price table or when usage is incomplete; callers then keep
 * the full worst-case reservation so the daily cap stays conservative.
 */
export function actualIntakeCostUsd(
  modelId: string,
  promptTokens: number | null,
  completionTokens: number | null,
): number | null {
  const pricing = intakePricing(modelId);
  if (!pricing) return null;
  if (promptTokens === null || completionTokens === null) return null;
  return (
    (promptTokens * pricing.inputPerM +
      completionTokens * pricing.outputPerM) /
    1_000_000
  );
}

/* ------------------------------------------------------------------ */
/* Parsing and validation of the model output                          */
/* ------------------------------------------------------------------ */

export type IntakeValidationFailure = {
  ok: false;
  reason: "invalid_json" | "schema" | "no_lines";
  issues: string[];
};

export type IntakeValidationOutcome =
  | { ok: true; data: IntakeResult }
  | IntakeValidationFailure;

/** Strip an optional Markdown code fence and parse JSON; null when invalid. */
export function parseIntakeModelContent(content: string): unknown | null {
  let text = content.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fence) text = fence[1].trim();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/**
 * Normalise the strict-schema payload before Zod validation:
 * - empty label/summary strings become omitted values
 * - blank assumptions are dropped and strings trimmed
 */
export function normalizeIntakePayload(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.lines)) return raw;

  const lines = record.lines.map((line) => {
    if (!line || typeof line !== "object" || Array.isArray(line)) return line;
    const item = { ...(line as Record<string, unknown>) };
    if (typeof item.label === "string") {
      const trimmed = item.label.trim();
      if (trimmed === "") delete item.label;
      else item.label = trimmed;
    }
    if (Array.isArray(item.assumptions)) {
      item.assumptions = item.assumptions
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter((value) => value.length > 0);
    }
    return item;
  });

  const next: Record<string, unknown> = { lines };
  if (typeof record.summary === "string" && record.summary.trim() !== "") {
    next.summary = record.summary.trim();
  }
  return next;
}

/** Validate an already-parsed payload against the Zod intake schema. */
export function validateIntakePayload(raw: unknown): IntakeValidationOutcome {
  const normalized = normalizeIntakePayload(raw);
  const parsed = intakeResultSchema.safeParse(normalized);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "schema",
      issues: parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "root"}: ${issue.message}`,
      ),
    };
  }
  if (parsed.data.lines.length === 0) {
    return {
      ok: false,
      reason: "no_lines",
      issues: ["No workload lines were extracted"],
    };
  }
  return { ok: true, data: parsed.data };
}

/** Parse the raw completion string and validate it end to end. */
export function parseIntakeOutput(content: string): IntakeValidationOutcome {
  const raw = parseIntakeModelContent(content);
  if (raw === null) {
    return {
      ok: false,
      reason: "invalid_json",
      issues: ["Model output was not valid JSON"],
    };
  }
  return validateIntakePayload(raw);
}
