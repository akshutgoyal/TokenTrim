import { NextResponse } from "next/server";
import { intakeRequestSchema } from "@/lib/schema/intake";
import { getConfig } from "@/lib/server/config";
import { jsonError, readJsonBody } from "@/lib/server/http";
import {
  enforceRateLimits,
  getClientIp,
  hashIp,
  type RateLimitRule,
} from "@/lib/server/rate-limit";
import { hasSharedState } from "@/lib/server/redis";
import {
  reconcileBudget,
  reserveBudget,
  secondsUntilUtcMidnight,
} from "@/lib/server/budget";
import { logLlmCallSafely } from "@/lib/server/storage";
import { INTAKE_SYSTEM_PROMPT } from "@/lib/intake/prompt";
import {
  actualIntakeCostUsd,
  estimateWorstCaseUsd,
  parseIntakeOutput,
} from "@/lib/intake/parse";
import {
  IntakeProviderError,
  callIntakeModel,
} from "@/lib/intake/provider";

/**
 * POST /api/intake — one bounded LLM call that turns plain English into
 * schema-validated workload lines.
 *
 * Defences, in order:
 *   1. JSON body size cap + Zod length cap on the description
 *   2. Per-IP rate limits (burst + daily) on a salted IP hash
 *   3. Atomic worst-case reservation against the shared daily budget
 *   4. 20s provider timeout + output token cap + strict JSON schema
 *   5. Zod validation of the model output; never trusted raw
 */

const INTAKE_RATE_RULES: readonly RateLimitRule[] = [
  { limit: 6, windowSeconds: 10 * 60 },
  { limit: 30, windowSeconds: 24 * 60 * 60 },
];

const MAX_BODY_BYTES = 8_192;

export async function POST(request: Request): Promise<NextResponse> {
  const config = getConfig();

  const raw = await readJsonBody(request, MAX_BODY_BYTES);
  if (!raw.ok) {
    return jsonError(
      raw.reason === "too_large" ? 413 : 400,
      "invalid_request",
      "Send a JSON body with a workload description under 2,000 characters.",
    );
  }

  const parsed = intakeRequestSchema.safeParse(raw.body);
  if (!parsed.success) {
    return jsonError(
      400,
      "invalid_request",
      parsed.error.issues[0]?.message ?? "Describe your workload in a sentence or two.",
    );
  }
  const description = parsed.data.description;

  if (!config.llmEnabled) {
    const disabledByFlag = process.env.LLM_ENABLED === "false";
    return jsonError(
      503,
      disabledByFlag ? "ai_disabled" : "ai_unavailable",
      disabledByFlag
        ? "Plain-English intake is switched off on this deployment."
        : "Plain-English intake is not configured on this deployment.",
    );
  }

  // Without shared rate-limit/budget state (Postgres or Redis) in production
  // the daily cap would be per-instance, so fail closed instead of risking
  // spend above $5/day.
  if (config.nodeEnv === "production" && !hasSharedState()) {
    return jsonError(
      503,
      "ai_unavailable",
      "Plain-English intake is unavailable because the shared budget guard is not configured.",
    );
  }

  // 1. Per-IP rate limits
  const ipHash = hashIp(getClientIp(request.headers), config.ipHashSalt);
  try {
    const limit = await enforceRateLimits("intake", ipHash, INTAKE_RATE_RULES);
    if (!limit.success) {
      return jsonError(
        429,
        "rate_limited",
        "Too many intake requests from this connection. Please wait a few minutes and try again.",
        { "Retry-After": String(limit.retryAfterSeconds) },
      );
    }
  } catch (error) {
    console.error("[tokentrim] intake rate-limit check failed", error);
    return jsonError(
      503,
      "ai_unavailable",
      "Intake is temporarily unavailable. Use the manual form below.",
    );
  }

  // 2. Atomic worst-case budget reservation
  const worstCaseUsd = estimateWorstCaseUsd(
    INTAKE_SYSTEM_PROMPT.length,
    description.length,
    config.intakeModel,
  );
  let reservation: Awaited<ReturnType<typeof reserveBudget>>;
  try {
    reservation = await reserveBudget(worstCaseUsd, config.llmDailyBudgetUsd);
  } catch (error) {
    console.error("[tokentrim] budget reservation failed", error);
    return jsonError(
      503,
      "ai_unavailable",
      "Intake is temporarily unavailable. Use the manual form below.",
    );
  }

  if (!reservation.allowed) {
    await logLlmCallSafely({
      model: config.intakeModel,
      status: "budget_exceeded",
      inputChars: description.length,
      estimatedCostUsd: 0,
      actualCostUsd: 0,
      promptTokens: null,
      completionTokens: null,
      latencyMs: null,
    });
    return jsonError(
      429,
      "budget_exhausted",
      "Today’s AI intake budget is used up. Use the manual form below — every calculation still works.",
      { "Retry-After": String(secondsUntilUtcMidnight()) },
    );
  }

  // 3. The single LLM call
  try {
    const call = await callIntakeModel(description, config);
    const outcome = parseIntakeOutput(call.content);
    const actualUsd = actualIntakeCostUsd(
      config.intakeModel,
      call.promptTokens,
      call.completionTokens,
    );
    if (actualUsd !== null) {
      await reconcileBudget(reservation.key, worstCaseUsd, actualUsd).catch(
        (error) => {
          console.error("[tokentrim] budget reconciliation failed", error);
        },
      );
    }

    await logLlmCallSafely({
      model: config.intakeModel,
      status: outcome.ok
        ? "ok"
        : outcome.reason === "no_lines"
          ? "no_workload"
          : "invalid_output",
      inputChars: description.length,
      estimatedCostUsd: worstCaseUsd,
      actualCostUsd: actualUsd ?? worstCaseUsd,
      promptTokens: call.promptTokens,
      completionTokens: call.completionTokens,
      latencyMs: call.latencyMs,
    });

    if (!outcome.ok) {
      if (outcome.reason === "no_lines") {
        return jsonError(
          422,
          "no_workload_found",
          "We couldn’t find an LLM workload in that description. Add the model, rough request volume or task — or enter it manually below.",
        );
      }
      return jsonError(
        422,
        "invalid_ai_output",
        "The AI response didn’t match our schema, so we didn’t use it.",
      );
    }

    return NextResponse.json({
      lines: outcome.data.lines,
      summary: outcome.data.summary,
      meta: { model: config.intakeModel },
    });
  } catch (error) {
    // No usable completion arrived: release the whole reservation.
    await reconcileBudget(reservation.key, worstCaseUsd, 0).catch((err) => {
      console.error("[tokentrim] budget refund failed", err);
    });
    const isTimeout = error instanceof IntakeProviderError && error.code === "ai_timeout";
    const status = error instanceof IntakeProviderError ? error.httpStatus : undefined;
    console.error("[tokentrim] intake model call failed", {
      code: error instanceof IntakeProviderError ? error.code : "unknown",
      providerStatus: status ?? null,
    });
    await logLlmCallSafely({
      model: config.intakeModel,
      status: isTimeout ? "ai_timeout" : "provider_error",
      inputChars: description.length,
      estimatedCostUsd: worstCaseUsd,
      actualCostUsd: 0,
      promptTokens: null,
      completionTokens: null,
      latencyMs: null,
    });
    if (isTimeout) {
      return jsonError(
        504,
        "ai_timeout",
        "The AI intake timed out. Enter your numbers in the manual form below — the cost engine doesn’t need AI.",
      );
    }
    return jsonError(
      502,
      "ai_error",
      "The AI intake service didn’t respond correctly. Use the manual form below — every calculation still works.",
    );
  }
}
