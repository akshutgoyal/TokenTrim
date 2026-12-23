import type { ServerConfig } from "../server/config";
import {
  INTAKE_TIMEOUT_MS,
  IntakeProviderError,
  asTokenCount,
  isAbortLike,
  type IntakeModelCall,
} from "./errors";
import {
  INTAKE_JSON_SCHEMA,
  INTAKE_SYSTEM_PROMPT,
  MAX_INTAKE_OUTPUT_TOKENS,
  buildIntakeUserMessage,
} from "./prompt";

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

/**
 * One structured-output call to an OpenAI-compatible Chat Completions
 * endpoint (used by the OpenAI provider and any compatible gateway).
 */
export async function callOpenAICompatibleIntakeModel(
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
