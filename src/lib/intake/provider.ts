import type { ServerConfig } from "../server/config";
import {
  callBedrockIntakeModel,
  type BedrockConverseClient,
} from "./bedrock";
import type { IntakeModelCall } from "./errors";
import { callOpenAICompatibleIntakeModel } from "./openai";

export { INTAKE_TIMEOUT_MS, IntakeProviderError } from "./errors";
export type { IntakeModelCall } from "./errors";

export interface IntakeCallDeps {
  fetchImpl?: typeof fetch;
  bedrockClient?: BedrockConverseClient;
}

/**
 * Dispatch the single intake call to the configured provider:
 * AWS Bedrock Converse or an OpenAI-compatible Chat Completions endpoint.
 */
export async function callIntakeModel(
  description: string,
  config: ServerConfig,
  deps: IntakeCallDeps = {},
): Promise<IntakeModelCall> {
  if (config.intakeProvider === "bedrock") {
    return callBedrockIntakeModel(description, config, {
      client: deps.bedrockClient,
    });
  }
  return callOpenAICompatibleIntakeModel(
    description,
    config,
    deps.fetchImpl ?? fetch,
  );
}
