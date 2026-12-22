import { MODELS_BY_ID } from "../catalog/models";
import {
  intakeResultSchema,
  type IntakeResult,
} from "../schema/intake";
import { MAX_INTAKE_OUTPUT_TOKENS } from "./prompt";

/* ------------------------------------------------------------------ */
/* Cost estimation for the budget guard                                */
/* ------------------------------------------------------------------ */

export const UNKNOWN_MODEL_WORST_CASE_USD = 0.01;

/**
 * Gateway model ids (e.g. OpenRouter slugs) are not part of the cost-engine
 * catalog, but the intake budget still needs a defensible price. These use
 * DeepSeek's official peak list rates for V4.1 Flash, which are conservative
 * relative to the gateway's current promotional pricing.
 */
const GATEWAY_INTAKE_PRICING: Record<
  string,
  { inputPerM: number; outputPerM: number }
> = {
  "deepseek/deepseek-v4.1-flash": { inputPerM: 0.3, outputPerM: 1.2 },
  "deepseek/deepseek-v4.1-flash-1214": { inputPerM: 0.3, outputPerM: 1.2 },
};

function intakePricing(
  modelId: string,
): { inputPerM: number; outputPerM: number } | null {
  const catalogModel = MODELS_BY_ID.get(modelId);
  if (catalogModel) {
    return {
      inputPerM: catalogModel.pricing.inputPerM,
      outputPerM: catalogModel.pricing.outputPerM,
    };
  }
  return GATEWAY_INTAKE_PRICING[modelId] ?? null;
}

/**
 * Conservative worst-case cost of one intake call: assumes ~3 characters per
 * token for input, adds framing overhead, and reserves the full output cap.
 * Returns a flat conservative reserve when the configured model is not in the
 * catalog, since we cannot price it from sourced numbers.
 */
export function estimateWorstCaseUsd(
  systemPromptChars: number,
  descriptionChars: number,
  modelId: string,
  maxOutputTokens: number = MAX_INTAKE_OUTPUT_TOKENS,
): number {
  const pricing = intakePricing(modelId);
  if (!pricing) return UNKNOWN_MODEL_WORST_CASE_USD;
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
