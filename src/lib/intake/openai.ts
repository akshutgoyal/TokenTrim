import type { ServerConfig } from "../server/config";
import {
  INTAKE_JSON_SCHEMA,
  INTAKE_SYSTEM_PROMPT,
  MAX_INTAKE_OUTPUT_TOKENS,
  buildIntakeUserMessage,
} from "./prompt";

export const INTAKE_TIMEOUT_MS = 20_000;

export class IntakeProviderError extends Error {
  readonly code: "ai_timeout" | "ai_error";
  readonly httpStatus?: number;

  constructor(
    code: "ai_timeout" | "ai_error",
    message: string,
    httpStatus?: number,
  ) {
    super(message);
    this.name = "IntakeProviderError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface IntakeModelCall {
  content: string;
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
  latencyMs: number;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: { content?: unknown };
    finish_reason?: string;
  }>;
  usage?: {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
  };
}

function asTokenCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
}

function isAbortLike(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === "TimeoutError" ||
    error.name === "AbortError" ||
    error.message.toLowerCase().includes("timeout")
  );
}

/**
 * One structured-output call to the configured OpenAI-compatible endpoint.
 * The prompt is fixed, the output is bounded, and the request times out after
 * 20 seconds so a slow provider cannot hold a serverless invocation open.
 */
export async function callIntakeModel(
  description: string,
  config: ServerConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<IntakeModelCall> {
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetchImpl(`${config.openaiBaseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.openaiApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: config.intakeModel,
        messages: [
          { role: "system", content: INTAKE_SYSTEM_PROMPT },
          { role: "user", content: buildIntakeUserMessage(description) },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "workload_extraction",
            strict: true,
            schema: INTAKE_JSON_SCHEMA,
          },
        },
        max_completion_tokens: MAX_INTAKE_OUTPUT_TOKENS,
      }),
      signal: AbortSignal.timeout(INTAKE_TIMEOUT_MS),
    });
  } catch (error) {
    if (isAbortLike(error)) {
      throw new IntakeProviderError(
        "ai_timeout",
        "The intake model timed out.",
      );
    }
    throw new IntakeProviderError(
      "ai_error",
      "Could not reach the intake model.",
    );
  }

  if (!response.ok) {
    throw new IntakeProviderError(
      "ai_error",
      `The intake model returned HTTP ${response.status}.`,
      response.status,
    );
  }

  let payload: ChatCompletionResponse | null = null;
  try {
    payload = (await response.json()) as ChatCompletionResponse;
  } catch {
    payload = null;
  }

  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim() === "") {
    throw new IntakeProviderError(
      "ai_error",
      "The intake model returned an empty response.",
    );
  }

  return {
    content,
    model: config.intakeModel,
    promptTokens: asTokenCount(payload?.usage?.prompt_tokens),
    completionTokens: asTokenCount(payload?.usage?.completion_tokens),
    latencyMs: Date.now() - startedAt,
  };
}
