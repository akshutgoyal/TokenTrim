import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConverseCommand,
  type ConverseCommandOutput,
} from "@aws-sdk/client-bedrock-runtime";
import type { ServerConfig } from "../server/config";
import {
  buildBedrockConverseInput,
  callBedrockIntakeModel,
  resetBedrockClientCache,
  type BedrockConverseClient,
} from "./bedrock";
import {
  INTAKE_TIMEOUT_MS,
  IntakeProviderError,
  type IntakeModelCall,
} from "./errors";
import {
  INTAKE_JSON_SCHEMA,
  INTAKE_SYSTEM_PROMPT,
  MAX_INTAKE_OUTPUT_TOKENS,
  buildIntakeUserMessage,
} from "./prompt";

function config(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    intakeProvider: "bedrock",
    openaiApiKey: "",
    openaiBaseUrl: "https://api.openai.com/v1",
    intakeModel: "global.anthropic.claude-sonnet-5-6",
    bedrockRegion: "ap-south-1",
    bedrockEndpointUrl: "",
    llmEnabled: true,
    llmDailyBudgetUsd: 5,
    supabaseUrl: "",
    supabaseServiceRoleKey: "",
    databaseUrl: "",
    upstashUrl: "",
    upstashToken: "",
    resendApiKey: "",
    emailFrom: "TokenTrim <onboarding@resend.dev>",
    leadNotifyEmail: "",
    siteUrl: "http://localhost:3000",
    ipHashSalt: "salt",
    nodeEnv: "test",
    ...overrides,
  };
}

function converseOutput(
  content: string,
  usage: { inputTokens?: number; outputTokens?: number } = {
    inputTokens: 1234,
    outputTokens: 321,
  },
): ConverseCommandOutput {
  return {
    output: {
      message: {
        role: "assistant",
        content: [{ text: content }],
      },
    },
    stopReason: "end_turn",
    usage: {
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: undefined,
    },
    metrics: { latencyMs: 12 },
    $metadata: {},
  };
}

function makeClient(response: ConverseCommandOutput = converseOutput("{}")) {
  const send = vi.fn<
    (
      command: ConverseCommand,
      options?: { abortSignal?: AbortSignal },
    ) => Promise<ConverseCommandOutput>
  >(async () => response);
  const client: BedrockConverseClient = { send };
  return { client, send };
}

beforeEach(() => {
  resetBedrockClientCache();
});

afterEach(() => {
  vi.restoreAllMocks();
  resetBedrockClientCache();
});

describe("Bedrock Claude Sonnet 5.6 intake provider", () => {
  it("sends the fixed prompt, strict JSON schema and capped output via Converse, then maps usage", async () => {
    const payload = JSON.stringify({
      lines: [],
      summary: "No LLM workload found.",
    });
    const { client, send } = makeClient(converseOutput(payload));

    const call: IntakeModelCall = await callBedrockIntakeModel(
      "  A support bot on GPT, 40k chats a month  ",
      config(),
      { client },
    );

    expect(call).toMatchObject({
      content: payload,
      model: "global.anthropic.claude-sonnet-5-6",
      promptTokens: 1234,
      completionTokens: 321,
    });
    expect(call.latencyMs).toBeGreaterThanOrEqual(0);

    expect(send).toHaveBeenCalledTimes(1);
    const [command, options] = send.mock.calls[0]!;
    expect(command).toBeInstanceOf(ConverseCommand);
    const input = command.input;
    expect(input.modelId).toBe("global.anthropic.claude-sonnet-5-6");
    expect(input.system).toEqual([{ text: INTAKE_SYSTEM_PROMPT }]);
    expect(input.messages).toEqual([
      {
        role: "user",
        content: [{ text: "A support bot on GPT, 40k chats a month" }],
      },
    ]);
    expect(input.inferenceConfig).toEqual({
      maxTokens: MAX_INTAKE_OUTPUT_TOKENS,
      temperature: 0,
    });
    expect(input.outputConfig?.textFormat?.type).toBe("json_schema");
    const structure = input.outputConfig?.textFormat?.structure;
    expect(structure && "jsonSchema" in structure).toBe(true);
    const jsonSchema =
      structure && "jsonSchema" in structure ? structure.jsonSchema : undefined;
    expect(jsonSchema?.name).toBe("workload_extraction");
    expect(JSON.parse(jsonSchema?.schema ?? "")).toEqual(INTAKE_JSON_SCHEMA);
    expect(options?.abortSignal).toBeInstanceOf(AbortSignal);
    expect(options?.abortSignal?.aborted).toBe(false);
    expect(INTAKE_TIMEOUT_MS).toBe(20_000);
  });

  it("caps the user message and accepts extra non-text content blocks", async () => {
    const longDescription = `  ${"x".repeat(2500)}  `;
    const input = buildBedrockConverseInput(longDescription, config());
    const content = input.messages?.[0]?.content;
    expect(content?.[0]).toEqual({
      text: buildIntakeUserMessage(longDescription),
    });
    expect(content?.[0] && "text" in content[0] ? content[0].text : "").toHaveLength(2000);

    const response = converseOutput("");
    response.output = {
      message: {
        role: "assistant",
        content: [
          { text: '{"lines":' },
          { text: '[],"summary":"none"}' },
        ],
      },
    };
    const { client } = makeClient(response);
    const call = await callBedrockIntakeModel("short description", config(), {
      client,
    });
    expect(call.content).toBe('{"lines":[],"summary":"none"}');
  });

  it("maps provider-reported missing usage to null tokens so the route keeps the worst-case reserve", async () => {
    const { client } = makeClient(
      converseOutput('{"lines":[],"summary":""}', {}),
    );
    const call = await callBedrockIntakeModel("short description", config(), {
      client,
    });
    expect(call.promptTokens).toBeNull();
    expect(call.completionTokens).toBeNull();
  });

  it("throws an empty-response ai_error when the model returns no text", async () => {
    const empty = converseOutput("");
    empty.output = {
      message: { role: "assistant", content: [] },
    };
    const { client } = makeClient(empty);
    await expect(
      callBedrockIntakeModel("short description", config(), { client }),
    ).rejects.toMatchObject({
      name: "IntakeProviderError",
      code: "ai_error",
      message: "The intake model returned an empty response.",
    });
  });

  it("preserves the AWS HTTP status in ai_error without leaking provider details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const denied = Object.assign(new Error("secret AWS detail"), {
      name: "AccessDeniedException",
      $metadata: { httpStatusCode: 403 },
    });
    const send = vi.fn(async () => {
      throw denied;
    });
    const client: BedrockConverseClient = { send };

    const failure = await callBedrockIntakeModel(
      "short description",
      config(),
      { client },
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(IntakeProviderError);
    expect(failure).toMatchObject({
      code: "ai_error",
      httpStatus: 403,
      message: "The intake model returned HTTP 403.",
    });
    expect(JSON.stringify(failure)).not.toContain("secret AWS detail");
    expect(log).toHaveBeenCalledWith("[tokentrim] bedrock converse failed", {
      errorName: "AccessDeniedException",
      providerStatus: 403,
    });
  });

  it("maps network errors to ai_error and aborts/timeouts to ai_timeout", async () => {
    const networkSend = vi.fn(async () => {
      throw new Error("socket hang up");
    });
    const networkClient: BedrockConverseClient = { send: networkSend };
    await expect(
      callBedrockIntakeModel("short description", config(), {
        client: networkClient,
      }),
    ).rejects.toMatchObject({ code: "ai_error", httpStatus: undefined });

    const timeoutSend = vi.fn(async () => {
      throw new DOMException(
        "The operation was aborted due to timeout",
        "TimeoutError",
      );
    });
    const timeoutClient: BedrockConverseClient = { send: timeoutSend };
    await expect(
      callBedrockIntakeModel("short description", config(), {
        client: timeoutClient,
      }),
    ).rejects.toMatchObject({
      code: "ai_timeout",
      message: "The intake model timed out.",
    });
  });
});
