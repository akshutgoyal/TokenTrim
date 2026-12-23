import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ConverseCommandInput,
  type ConverseCommandOutput,
} from "@aws-sdk/client-bedrock-runtime";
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

/**
 * Minimal client surface used by the intake call. The real BedrockRuntimeClient
 * satisfies it; tests inject a fake so the provider contract stays network-free.
 */
export interface BedrockConverseClient {
  send(
    command: ConverseCommand,
    options?: { abortSignal?: AbortSignal },
  ): Promise<ConverseCommandOutput>;
}

export interface BedrockCallDeps {
  client?: BedrockConverseClient;
  now?: () => number;
}

let cachedClient: { key: string; client: BedrockConverseClient } | null = null;

/** Clear the module-level client (tests and config changes). */
export function resetBedrockClientCache(): void {
  cachedClient = null;
}

function getBedrockClient(config: ServerConfig): BedrockConverseClient {
  const key = `${config.bedrockRegion}|${config.bedrockEndpointUrl}`;
  if (cachedClient?.key === key) return cachedClient.client;
  const client = new BedrockRuntimeClient({
    region: config.bedrockRegion,
    ...(config.bedrockEndpointUrl
      ? { endpoint: config.bedrockEndpointUrl }
      : {}),
    // One user click = at most one provider request (docs promise no retries).
    maxAttempts: 1,
  });
  cachedClient = { key, client };
  return client;
}

function providerStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const metadata = (error as { $metadata?: { httpStatusCode?: unknown } })
    .$metadata;
  if (metadata && typeof metadata.httpStatusCode === "number") {
    return metadata.httpStatusCode;
  }
  const statusCode = (error as { statusCode?: unknown }).statusCode;
  return typeof statusCode === "number" ? statusCode : undefined;
}

/** Converse request: fixed system prompt, capped user text, JSON-schema output. */
export function buildBedrockConverseInput(
  description: string,
  config: ServerConfig,
): ConverseCommandInput {
  return {
    modelId: config.intakeModel,
    system: [{ text: INTAKE_SYSTEM_PROMPT }],
    messages: [
      {
        role: "user",
        content: [{ text: buildIntakeUserMessage(description) }],
      },
    ],
    inferenceConfig: {
      maxTokens: MAX_INTAKE_OUTPUT_TOKENS,
      temperature: 0,
    },
    outputConfig: {
      textFormat: {
        type: "json_schema",
        structure: {
          jsonSchema: {
            name: "workload_extraction",
            description:
              "TokenTrim workload lines extracted from the user's description.",
            schema: JSON.stringify(INTAKE_JSON_SCHEMA),
          },
        },
      },
    },
  };
}

function extractText(output: ConverseCommandOutput["output"]): string {
  if (!output || !("message" in output) || !output.message) return "";
  const content = output.message.content;
  if (!Array.isArray(content)) return "";
  return content
    .map((block) => {
      if (
        block &&
        typeof block === "object" &&
        "text" in block &&
        typeof block.text === "string"
      ) {
        return block.text;
      }
      return "";
    })
    .join("")
    .trim();
}

/**
 * One structured-output call to AWS Bedrock (Converse API with JSON-schema
 * outputConfig). Credentials come from the standard AWS chain: the Lambda
 * execution role in production, or the local CLI/profile in development.
 */
export async function callBedrockIntakeModel(
  description: string,
  config: ServerConfig,
  deps: BedrockCallDeps = {},
): Promise<IntakeModelCall> {
  const now = deps.now ?? Date.now;
  const startedAt = now();
  const client = deps.client ?? getBedrockClient(config);
  const command = new ConverseCommand(
    buildBedrockConverseInput(description, config),
  );

  let response: ConverseCommandOutput;
  try {
    response = await client.send(command, {
      abortSignal: AbortSignal.timeout(INTAKE_TIMEOUT_MS),
    });
  } catch (error) {
    if (isAbortLike(error)) {
      throw new IntakeProviderError(
        "ai_timeout",
        "The intake model timed out.",
      );
    }
    const status = providerStatus(error);
    console.error("[tokentrim] bedrock converse failed", {
      errorName: error instanceof Error ? error.name : "unknown",
      providerStatus: status ?? null,
    });
    throw new IntakeProviderError(
      "ai_error",
      status
        ? `The intake model returned HTTP ${status}.`
        : "Could not reach the intake model.",
      status,
    );
  }

  const content = extractText(response.output);
  if (content === "") {
    throw new IntakeProviderError(
      "ai_error",
      "The intake model returned an empty response.",
    );
  }

  return {
    content,
    model: config.intakeModel,
    promptTokens: asTokenCount(response.usage?.inputTokens),
    completionTokens: asTokenCount(response.usage?.outputTokens),
    latencyMs: now() - startedAt,
  };
}
