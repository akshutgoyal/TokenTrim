import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBedrockClientCache } from "@/lib/intake/bedrock";
import { INTAKE_JSON_SCHEMA } from "@/lib/intake/prompt";
import { budgetKey } from "@/lib/server/budget";
import { getConfig } from "@/lib/server/config";
import { getMemoryRedisValue, resetMemoryRedis } from "@/lib/server/redis";
import {
  getMemoryLlmCalls,
  resetMemoryStorage,
} from "@/lib/server/storage";
import { POST } from "./route";

const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));

vi.mock("@aws-sdk/client-bedrock-runtime", () => {
  class BedrockRuntimeClient {
    send = sendMock;
  }
  class ConverseCommand {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }
  return { BedrockRuntimeClient, ConverseCommand };
});

const MODEL = "global.anthropic.claude-sonnet-5-6";
const VALID_BODY = {
  description: "A support chatbot on GPT with about 40k chats a month",
};

function modelContent() {
  return JSON.stringify({
    lines: [
      {
        label: "Support chat",
        provider: "openai",
        modelId: "gpt-6.3-astra",
        requestsPerMonth: 40_000,
        inputTokensPerRequest: 1_500,
        outputTokensPerRequest: 400,
        taskType: "chat",
        qualityRequirement: "good-enough",
        repeatedPrefixShare: 0.6,
        batchEligibleShare: 0.2,
        inferredFields: ["requestsPerMonth"],
        assumptions: ["Assumed 40,000 chats/month."],
      },
    ],
    summary: "Support bot",
  });
}

function converseResponse(
  content = modelContent(),
  usage: { inputTokens?: number; outputTokens?: number } = {
    inputTokens: 900,
    outputTokens: 200,
  },
) {
  return {
    output: {
      message: { role: "assistant", content: [{ text: content }] },
    },
    stopReason: "end_turn",
    usage,
    metrics: { latencyMs: 25 },
    $metadata: { httpStatusCode: 200 },
  };
}

function postIntake(body: unknown): Promise<Response> {
  return POST(
    new Request("http://localhost:3000/api/intake", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.10",
      },
      body: JSON.stringify(body),
    }),
  );
}

async function readError(response: Response) {
  const json = (await response.json()) as {
    error: { code: string; message: string };
  };
  return json.error;
}

beforeEach(() => {
  resetMemoryRedis();
  resetMemoryStorage();
  resetBedrockClientCache();
  sendMock.mockReset();
  vi.stubEnv("INTAKE_PROVIDER", "bedrock");
  vi.stubEnv("BEDROCK_MODEL_ID", MODEL);
  vi.stubEnv("BEDROCK_REGION", "ap-south-1");
  vi.stubEnv("BEDROCK_ENDPOINT_URL", "");
  vi.stubEnv("AWS_REGION", "");
  vi.stubEnv("AWS_DEFAULT_REGION", "");
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubEnv("OPENAI_BASE_URL", "");
  vi.stubEnv("INTAKE_MODEL", "");
  vi.stubEnv("LLM_ENABLED", "true");
  vi.stubEnv("LLM_DAILY_BUDGET_USD", "5");
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  vi.stubEnv("KV_REST_API_URL", "");
  vi.stubEnv("KV_REST_API_TOKEN", "");
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("SUPABASE_DB_URL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetMemoryRedis();
  resetMemoryStorage();
  resetBedrockClientCache();
});

describe("POST /api/intake — AWS Bedrock Claude Sonnet 5.6 provider", () => {
  it("calls Converse with the strict schema, returns validated lines and reconciles Sonnet 5.6 cost", async () => {
    sendMock.mockResolvedValue(converseResponse());

    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.lines).toHaveLength(1);
    expect(body.lines[0]).toMatchObject({
      modelId: "gpt-6.3-astra",
      requestsPerMonth: 40_000,
      label: "Support chat",
    });
    expect(body.summary).toBe("Support bot");
    expect(body.meta).toEqual({ model: MODEL });

    expect(sendMock).toHaveBeenCalledTimes(1);
    const [command, options] = sendMock.mock.calls[0]!;
    const input = command.input;
    expect(input.modelId).toBe(MODEL);
    expect(input.messages).toEqual([
      { role: "user", content: [{ text: VALID_BODY.description }] },
    ]);
    expect(input.outputConfig.textFormat.type).toBe("json_schema");
    expect(
      JSON.parse(
        input.outputConfig.textFormat.structure.jsonSchema.schema,
      ),
    ).toEqual(INTAKE_JSON_SCHEMA);
    expect(options.abortSignal).toBeInstanceOf(AbortSignal);

    // Global inference profile rate: $2 input / $10 output per 1M tokens.
    const actual = (900 * 2 + 200 * 10) / 1_000_000;
    expect(getMemoryRedisValue(budgetKey())).toBeCloseTo(actual, 6);

    const logs = getMemoryLlmCalls();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      model: MODEL,
      status: "ok",
      inputChars: VALID_BODY.description.length,
      promptTokens: 900,
      completionTokens: 200,
    });
    expect(logs[0]!.actualCostUsd).toBeCloseTo(actual, 9);
    expect(logs[0]!.latencyMs).not.toBeNull();
  });

  it("accepts an inference-profile ARN in BEDROCK_MODEL_ID and still reconciles at published rates", async () => {
    const arn =
      "arn:aws:bedrock:ap-south-1:523948414839:inference-profile/global.anthropic.claude-sonnet-5-6";
    vi.stubEnv("BEDROCK_MODEL_ID", arn);
    sendMock.mockResolvedValue(converseResponse());

    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.meta).toEqual({ model: arn });
    expect(sendMock.mock.calls[0]![0].input.modelId).toBe(arn);
    expect(getMemoryRedisValue(budgetKey())).toBeCloseTo(
      (900 * 2 + 200 * 10) / 1_000_000,
      6,
    );
  });

  it("defaults to global Sonnet 5.6 and ap-south-1 without requiring an OpenAI key", () => {
    vi.stubEnv("BEDROCK_MODEL_ID", "");
    vi.stubEnv("BEDROCK_REGION", "");
    vi.stubEnv("AWS_REGION", "");
    let config = getConfig();
    expect(config.intakeProvider).toBe("bedrock");
    expect(config.intakeModel).toBe("global.anthropic.claude-sonnet-5-6");
    expect(config.bedrockRegion).toBe("ap-south-1");
    expect(config.llmEnabled).toBe(true);

    vi.stubEnv("AWS_REGION", "us-east-1");
    config = getConfig();
    expect(config.bedrockRegion).toBe("us-east-1");

    vi.stubEnv("INTAKE_PROVIDER", "");
    config = getConfig();
    expect(config.intakeProvider).toBe("openai");
    expect(config.llmEnabled).toBe(false);
  });

  it("returns 502 ai_error, logs the provider failure and refunds the reservation when Bedrock denies access", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    sendMock.mockRejectedValue(
      Object.assign(new Error("not available for this account"), {
        name: "AccessDeniedException",
        $metadata: { httpStatusCode: 403 },
      }),
    );

    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(502);
    expect((await readError(response)).code).toBe("ai_error");
    expect(getMemoryRedisValue(budgetKey()) ?? 0).toBe(0);
    expect(getMemoryLlmCalls()[0]).toMatchObject({
      model: MODEL,
      status: "provider_error",
      actualCostUsd: 0,
    });
  });

  it("returns 504 ai_timeout and refunds the reservation when Bedrock times out", async () => {
    sendMock.mockRejectedValue(
      new DOMException("The operation was aborted due to timeout", "TimeoutError"),
    );

    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(504);
    expect((await readError(response)).code).toBe("ai_timeout");
    expect(getMemoryRedisValue(budgetKey()) ?? 0).toBe(0);
    expect(getMemoryLlmCalls()[0]!.status).toBe("ai_timeout");
  });

  it("honours LLM_ENABLED=false and the daily budget guard before calling Bedrock", async () => {
    vi.stubEnv("LLM_ENABLED", "false");
    const disabled = await postIntake(VALID_BODY);
    expect(disabled.status).toBe(503);
    expect((await readError(disabled)).code).toBe("ai_disabled");
    expect(sendMock).not.toHaveBeenCalled();

    vi.stubEnv("LLM_ENABLED", "true");
    vi.stubEnv("LLM_DAILY_BUDGET_USD", "0.000001");
    const overBudget = await postIntake(VALID_BODY);
    expect(overBudget.status).toBe(429);
    expect((await readError(overBudget)).code).toBe("budget_exhausted");
    expect(sendMock).not.toHaveBeenCalled();
  });
});
