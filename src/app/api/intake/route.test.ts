import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getModel } from "@/lib/catalog/models";
import { INTAKE_SYSTEM_PROMPT, MAX_INTAKE_OUTPUT_TOKENS } from "@/lib/intake/prompt";
import { budgetKey } from "@/lib/server/budget";
import { getConfig } from "@/lib/server/config";
import { getMemoryRedisValue, resetMemoryRedis } from "@/lib/server/redis";
import { checkRateLimit, hashIp } from "@/lib/server/rate-limit";
import {
  getMemoryLlmCalls,
  resetMemoryStorage,
} from "@/lib/server/storage";
import { POST } from "./route";

const MODEL = "gpt-6.3-astra";

function rawLine(overrides: Record<string, unknown> = {}) {
  return {
    label: "Support chat",
    provider: "openai",
    modelId: MODEL,
    requestsPerMonth: 40_000,
    inputTokensPerRequest: 1_500,
    outputTokensPerRequest: 400,
    taskType: "chat",
    qualityRequirement: "good-enough",
    repeatedPrefixShare: 0.6,
    batchEligibleShare: 0.2,
    inferredFields: ["requestsPerMonth"],
    assumptions: ["Assumed 40,000 chats/month."],
    ...overrides,
  };
}

function modelContent(payload: unknown = { lines: [rawLine()], summary: "Support bot" }) {
  return JSON.stringify(payload);
}

function completionResponse(
  content = modelContent(),
  usage: { prompt_tokens?: number; completion_tokens?: number } = {
    prompt_tokens: 900,
    completion_tokens: 200,
  },
): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content }, finish_reason: "stop" }],
      usage,
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function postIntake(
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  return POST(
    new Request("http://localhost:3000/api/intake", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.10",
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

function stubFetch(handler: (...args: Parameters<typeof fetch>) => Promise<Response>) {
  const mock = vi.fn(handler);
  vi.stubGlobal("fetch", mock);
  return mock;
}

async function readError(response: Response) {
  const json = (await response.json()) as { error: { code: string; message: string } };
  return json.error;
}

const VALID_BODY = { description: "A support chatbot on GPT with about 40k chats a month" };

beforeEach(() => {
  resetMemoryRedis();
  resetMemoryStorage();
  vi.stubEnv("INTAKE_PROVIDER", "");
  vi.stubEnv("BEDROCK_MODEL_ID", "");
  vi.stubEnv("BEDROCK_REGION", "");
  vi.stubEnv("BEDROCK_ENDPOINT_URL", "");
  vi.stubEnv("OPENAI_API_KEY", "sk-test-key");
  vi.stubEnv("OPENAI_BASE_URL", "https://api.openai.com/v1");
  vi.stubEnv("INTAKE_MODEL", MODEL);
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
  vi.unstubAllGlobals();
  resetMemoryRedis();
  resetMemoryStorage();
});

describe("POST /api/intake — success path and provider contract", () => {
  it("returns validated lines, calls the provider with strict structured output, and reconciles the budget", async () => {
    const fetchMock = stubFetch(async () => completionResponse());

    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.lines).toHaveLength(1);
    expect(body.lines[0]).toMatchObject({
      modelId: MODEL,
      requestsPerMonth: 40_000,
      label: "Support chat",
    });
    expect(body.summary).toBe("Support bot");
    expect(body.meta).toEqual({ model: MODEL });
    expect(JSON.stringify(body)).not.toContain("sk-test-key");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-test-key");
    const sent = JSON.parse(String(init?.body)) as {
      model: string;
      messages: Array<{ role: string; content: string }>;
      response_format: {
        type: string;
        json_schema: { strict: boolean; schema: unknown };
      };
      max_completion_tokens: number;
    };
    expect(sent.model).toBe(MODEL);
    expect(sent.messages[0]).toEqual({
      role: "system",
      content: INTAKE_SYSTEM_PROMPT,
    });
    expect(sent.messages[1]).toEqual({
      role: "user",
      content: VALID_BODY.description,
    });
    expect(sent.response_format.type).toBe("json_schema");
    expect(sent.response_format.json_schema.strict).toBe(true);
    expect(sent.max_completion_tokens).toBe(MAX_INTAKE_OUTPUT_TOKENS);

    // Budget reserved worst case, then reconciled to provider-reported usage.
    const pricing = getModel(MODEL).pricing;
    const actual =
      (900 * pricing.inputPerM + 200 * pricing.outputPerM) / 1_000_000;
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

  it("sends only the description as the user message, never other form data", async () => {
    const fetchMock = stubFetch(async () => completionResponse());
    await postIntake({
      description: "Support bot on Claude Sonnet, 10,000 chats a month",
      email: "should-not-be-forwarded@example.com",
    });
    const sent = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body)) as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(sent.messages).toHaveLength(2);
    expect(JSON.stringify(sent.messages)).not.toContain("should-not-be-forwarded");
  });
});

describe("POST /api/intake — rejecting bad model output", () => {
  it("returns 422 invalid_ai_output when the model returns non-JSON, and still reconciles actual cost", async () => {
    stubFetch(async () => completionResponse("Here you go: not json"));
    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(422);
    expect((await readError(response)).code).toBe("invalid_ai_output");

    const logs = getMemoryLlmCalls();
    expect(logs[0]!.status).toBe("invalid_output");
    const pricing = getModel(MODEL).pricing;
    const actual =
      (900 * pricing.inputPerM + 200 * pricing.outputPerM) / 1_000_000;
    expect(getMemoryRedisValue(budgetKey())).toBeCloseTo(actual, 6);
  });

  it("returns 422 invalid_ai_output when schema validation fails (hallucinated model or out-of-range values)", async () => {
    const badPayload = {
      lines: [rawLine({ modelId: "gpt-9-unicorn", requestsPerMonth: 0 })],
      summary: "Nope",
    };
    stubFetch(async () => completionResponse(modelContent(badPayload)));
    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(422);
    expect((await readError(response)).code).toBe("invalid_ai_output");
    expect(getMemoryLlmCalls()[0]!.status).toBe("invalid_output");
  });

  it("returns 422 no_workload_found when the model extracts zero lines", async () => {
    stubFetch(async () =>
      completionResponse(
        modelContent({ lines: [], summary: "No LLM usage was described." }),
      ),
    );
    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(422);
    expect((await readError(response)).code).toBe("no_workload_found");
    expect(getMemoryLlmCalls()[0]!.status).toBe("no_workload");
  });
});

describe("POST /api/intake — input validation, AI toggles and abuse limits", () => {
  it("rejects malformed JSON, wrong content type, short and oversized descriptions before any model call", async () => {
    const fetchMock = stubFetch(async () => completionResponse());

    const wrongType = await postIntake(VALID_BODY, { "content-type": "text/plain" });
    expect(wrongType.status).toBe(400);

    const malformed = await postIntake("{not json");
    expect(malformed.status).toBe(400);

    const tooShort = await postIntake({ description: "hi" });
    expect(tooShort.status).toBe(400);
    expect((await readError(tooShort)).code).toBe("invalid_request");

    const tooLong = await postIntake({ description: "x".repeat(2001) });
    expect(tooLong.status).toBe(400);

    const notObject = await postIntake(["hello", "world", "this is an array"]);
    expect(notObject.status).toBe(400);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 503 ai_unavailable when the model is not configured or disabled", async () => {
    const fetchMock = stubFetch(async () => completionResponse());
    vi.stubEnv("OPENAI_API_KEY", "");
    const missingKey = await postIntake(VALID_BODY);
    expect(missingKey.status).toBe(503);
    expect((await readError(missingKey)).code).toBe("ai_unavailable");

    vi.stubEnv("OPENAI_API_KEY", "sk-test-key");
    vi.stubEnv("LLM_ENABLED", "false");
    const disabled = await postIntake(VALID_BODY);
    expect(disabled.status).toBe(503);
    expect((await readError(disabled)).code).toBe("ai_disabled");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails closed in production without shared state so the daily cap cannot degrade", async () => {
    const fetchMock = stubFetch(async () => completionResponse());
    vi.stubEnv("NODE_ENV", "production");
    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(503);
    expect((await readError(response)).code).toBe("ai_unavailable");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("enforces the per-IP burst limit (6 per 10 minutes) with Retry-After", async () => {
    const fetchMock = stubFetch(async () => completionResponse());
    for (let i = 0; i < 6; i += 1) {
      const response = await postIntake(VALID_BODY);
      expect(response.status).toBe(200);
    }
    const blocked = await postIntake(VALID_BODY);
    expect(blocked.status).toBe(429);
    expect((await readError(blocked)).code).toBe("rate_limited");
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledTimes(6);

    // Different IP is unaffected.
    const otherIp = await postIntake(VALID_BODY, {
      "x-forwarded-for": "203.0.113.99",
    });
    expect(otherIp.status).toBe(200);
  });

  it("enforces the per-IP daily limit (30 per 24 hours) independently of the burst window", async () => {
    const fetchMock = stubFetch(async () => completionResponse());
    const ip = "203.0.113.55";
    const ipHash = hashIp(ip, "tokentrim-local-dev-salt");
    // Simulate 30 requests earlier in the same UTC day (e.g. over five burst windows).
    for (let i = 0; i < 30; i += 1) {
      await checkRateLimit("intake", ipHash, { limit: 30, windowSeconds: 86_400 });
    }

    const blocked = await postIntake(VALID_BODY, { "x-forwarded-for": ip });
    expect(blocked.status).toBe(429);
    expect((await readError(blocked)).code).toBe("rate_limited");
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(10 * 60);
    expect(fetchMock).not.toHaveBeenCalled();

    // Another IP is still served.
    const otherIp = await postIntake(VALID_BODY, {
      "x-forwarded-for": "203.0.113.56",
    });
    expect(otherIp.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses the call when the worst-case reservation would exceed the daily budget", async () => {
    const fetchMock = stubFetch(async () => completionResponse());
    vi.stubEnv("LLM_DAILY_BUDGET_USD", "0.000001");
    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(429);
    expect((await readError(response)).code).toBe("budget_exhausted");
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getMemoryLlmCalls()[0]).toMatchObject({
      status: "budget_exceeded",
      actualCostUsd: 0,
    });
  });

  it("reserves a frontier-rate ceiling for unknown configured models before calling the provider", async () => {
    const fetchMock = stubFetch(async () => completionResponse());
    vi.stubEnv("INTAKE_MODEL", "custom-frontier-model");
    vi.stubEnv("LLM_DAILY_BUDGET_USD", "0.05");
    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(429);
    expect((await readError(response)).code).toBe("budget_exhausted");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getMemoryRedisValue(budgetKey()) ?? 0).toBe(0);
    expect(getMemoryLlmCalls()[0]).toMatchObject({
      model: "custom-frontier-model",
      status: "budget_exceeded",
    });
  });

  it("ignores attempts to raise the daily budget above the published $5 hard ceiling", () => {
    vi.stubEnv("LLM_DAILY_BUDGET_USD", "500");
    expect(getConfig().llmDailyBudgetUsd).toBe(5);
    vi.stubEnv("LLM_DAILY_BUDGET_USD", "2.5");
    expect(getConfig().llmDailyBudgetUsd).toBe(2.5);
    vi.stubEnv("LLM_DAILY_BUDGET_USD", "not-a-number");
    expect(getConfig().llmDailyBudgetUsd).toBe(5);
    vi.stubEnv("LLM_DAILY_BUDGET_USD", "-1");
    expect(getConfig().llmDailyBudgetUsd).toBe(5);
  });

  it("returns 502 ai_error and refunds the reservation when the provider errors", async () => {
    stubFetch(async () => new Response("upstream down", { status: 500 }));
    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(502);
    expect((await readError(response)).code).toBe("ai_error");
    const spend = getMemoryRedisValue(budgetKey()) ?? 0;
    expect(spend).toBe(0);
    expect(getMemoryLlmCalls()[0]).toMatchObject({
      status: "provider_error",
      actualCostUsd: 0,
    });
  });

  it("returns 504 ai_timeout and refunds the reservation when the provider times out", async () => {
    stubFetch(async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });
    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(504);
    expect((await readError(response)).code).toBe("ai_timeout");
    expect(getMemoryRedisValue(budgetKey()) ?? 0).toBe(0);
    expect(getMemoryLlmCalls()[0]!.status).toBe("ai_timeout");
  });

  it("treats an empty provider completion as ai_error and refunds", async () => {
    stubFetch(async () => completionResponse("   "));
    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(502);
    expect((await readError(response)).code).toBe("ai_error");
    expect(getMemoryRedisValue(budgetKey()) ?? 0).toBe(0);
  });

  it("keeps the full reservation when the provider reports no token usage", async () => {
    stubFetch(async () => completionResponse(modelContent(), {}));
    const response = await postIntake(VALID_BODY);
    expect(response.status).toBe(200);
    const spend = getMemoryRedisValue(budgetKey()) ?? 0;
    expect(spend).toBeGreaterThan(0);
    expect(getMemoryLlmCalls()[0]!.actualCostUsd).toBeGreaterThan(0);
  });
});
