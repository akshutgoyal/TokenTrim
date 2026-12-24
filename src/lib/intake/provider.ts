import type { ServerConfig } from "../server/config";
import type { IntakeModelCall } from "./errors";
import { callOpenAICompatibleIntakeModel } from "./openai";

export { INTAKE_TIMEOUT_MS, IntakeProviderError } from "./errors";
export type { IntakeModelCall } from "./errors";

/**
 * The single intake call: IsoQuant's OpenAI-compatible Chat Completions API
 * with strict JSON-schema structured output.
 */
export async function callIntakeModel(
  description: string,
  config: ServerConfig,
): Promise<IntakeModelCall> {
  return callOpenAICompatibleIntakeModel(description, config);
}
