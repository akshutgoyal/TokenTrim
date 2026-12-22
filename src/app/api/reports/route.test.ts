import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeWorkload } from "@/lib/engine/analyze";
import type { WorkloadLine } from "@/lib/engine/types";
import { getMemoryRedisValue, resetMemoryRedis } from "@/lib/server/redis";
import { getStorage, resetMemoryStorage } from "@/lib/server/storage";
import { loadStoredReport } from "@/lib/server/reports";
import { POST } from "./route";

const VALID_LINE: WorkloadLine = {
  id: "line-1",
  provider: "anthropic",
  modelId: "claude-sonnet-5.5",
  requestsPerMonth: 50_000,
  inputTokensPerRequest: 1_200,
  outputTokensPerRequest: 350,
  taskType: "rag",
  qualityRequirement: "good-enough",
  repeatedPrefixShare: 0.4,
  batchEligibleShare: 0.1,
};

function postReport(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost:3000/api/reports", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.20",
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

async function readError(response: Response) {
  const json = (await response.json()) as { error: { code: string; message: string } };
  return json.error;
}

beforeEach(() => {
  resetMemoryRedis();
  resetMemoryStorage();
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

describe("POST /api/reports", () => {
  it("recomputes the workload server-side, stores a PII-free snapshot and returns a slug", async () => {
    const response = await postReport({
      workload: { lines: [VALID_LINE] },
      // Extra client-sent fields must be ignored, not persisted.
      email: "private@example.com",
      results: { totals: { monthlySavings: 999_999 } },
    });
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.slug).toMatch(/^[A-Za-z0-9_-]{10}$/);
    expect(body.path).toBe(`/r/${body.slug}`);
    expect(new Date(body.createdAt).toString()).not.toBe("Invalid Date");

    const stored = await loadStoredReport(body.slug);
    expect(stored).not.toBeNull();
    expect(stored!.results).toEqual(
      analyzeWorkload({ lines: [VALID_LINE] }),
    );
    expect(stored!.results.totals.monthlySavings).not.toBe(999_999);
    expect(stored!.catalogCheckedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const serialized = JSON.stringify(stored);
    expect(serialized).not.toContain("private@example.com");
    expect(serialized).not.toContain('"monthlySavings":999999');
    expect(Object.keys(stored!).sort()).toEqual(
      [
        "catalogCheckedAt",
        "createdAt",
        "engineVersion",
        "results",
        "slug",
        "workload",
      ].sort(),
    );
  });

  it("rejects invalid workloads before storing anything", async () => {
    const cases: unknown[] = [
      { workload: { lines: [] } },
      { workload: { lines: [{ ...VALID_LINE, requestsPerMonth: 0 }] } },
      { workload: { lines: [{ ...VALID_LINE, provider: "openai" }] } },
      { workload: { lines: [{ ...VALID_LINE, repeatedPrefixShare: 2 }] } },
      { lines: [VALID_LINE] },
      null,
      [],
    ];
    for (const body of cases) {
      const response = await postReport(body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect((await readError(response)).code).toBe("invalid_workload");
    }
  });

  it("rejects wrong content types, malformed JSON and oversized bodies", async () => {
    const wrongType = await postReport({ workload: { lines: [VALID_LINE] } }, {
      "content-type": "text/plain",
    });
    expect(wrongType.status).toBe(400);
    expect((await readError(wrongType)).code).toBe("invalid_request");

    const malformed = await postReport("{nope");
    expect(malformed.status).toBe(400);

    const oversized = await postReport({
      workload: { lines: [VALID_LINE] },
      padding: "x".repeat(70_000),
    });
    expect(oversized.status).toBe(413);
  });

  it("rate limits report creation at 20 per 10 minutes per IP", async () => {
    for (let i = 0; i < 20; i += 1) {
      const response = await postReport({ workload: { lines: [VALID_LINE] } });
      expect(response.status).toBe(201);
    }
    const blocked = await postReport({ workload: { lines: [VALID_LINE] } });
    expect(blocked.status).toBe(429);
    expect((await readError(blocked)).code).toBe("rate_limited");
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("fails with 503 storage_unavailable in production when Supabase is not configured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = await postReport({ workload: { lines: [VALID_LINE] } });
    expect(response.status).toBe(503);
    expect((await readError(response)).code).toBe("storage_unavailable");
  });

  it("fails closed in production without shared Redis even when Supabase REST is configured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-key");
    const response = await postReport({ workload: { lines: [VALID_LINE] } });
    expect(response.status).toBe(503);
    expect((await readError(response)).code).toBe("rate_limit_unavailable");
    expect(getMemoryRedisValue("anything")).toBeNull();
  });

  it("loadStoredReport rejects malformed slugs and missing reports without throwing", async () => {
    expect(await loadStoredReport("short")).toBeNull();
    expect(await loadStoredReport("../../etc/passwd")).toBeNull();
    expect(await loadStoredReport("abcdefghij")).toBeNull();
    // Storage still empty: no budget/rate-limit side effects from lookups.
    expect(getMemoryRedisValue("anything")).toBeNull();
    expect(await getStorage().getReport("abcdefghij")).toBeNull();
  });
});
