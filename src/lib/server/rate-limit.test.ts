import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  budgetDateKey,
  budgetKey,
  reconcileBudget,
  reserveBudget,
  roundUsd,
  secondsUntilUtcMidnight,
} from "./budget";
import {
  checkRateLimit,
  enforceRateLimits,
  getClientIp,
  hashIp,
} from "./rate-limit";
import {
  SharedStateUnavailableError,
  createSharedState,
  getMemoryRedisValue,
  hasSharedState,
  resetMemoryRedis,
} from "./redis";
import {
  StorageUnavailableError,
  getStorage,
  isReportResult,
  mapReportRow,
} from "./storage";
import { analyzeWorkload, ENGINE_VERSION } from "../engine/analyze";
import type { Workload } from "../engine/types";

beforeEach(() => {
  resetMemoryRedis();
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("SUPABASE_DB_URL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("per-IP rate limiting", () => {
  it("allows requests up to the limit and then blocks with a retry hint", async () => {
    const rule = { limit: 2, windowSeconds: 600 };
    const first = await checkRateLimit("test", "ip-hash", rule);
    const second = await checkRateLimit("test", "ip-hash", rule);
    const third = await checkRateLimit("test", "ip-hash", rule);
    expect(first).toMatchObject({ success: true, remaining: 1 });
    expect(second).toMatchObject({ success: true, remaining: 0 });
    expect(third.success).toBe(false);
    expect(third.remaining).toBe(0);
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
    expect(third.retryAfterSeconds).toBeLessThanOrEqual(600);

    // A different identifier has its own bucket.
    expect((await checkRateLimit("test", "other-ip", rule)).success).toBe(true);
  });

  it("enforces stacked rules in order and stops on the first failure", async () => {
    const rules = [
      { limit: 2, windowSeconds: 600 },
      { limit: 2, windowSeconds: 86_400 },
    ] as const;
    expect((await enforceRateLimits("stacked", "id", rules)).success).toBe(true);
    expect((await enforceRateLimits("stacked", "id", rules)).success).toBe(true);
    const blocked = await enforceRateLimits("stacked", "id", rules);
    expect(blocked.success).toBe(false);
    expect(blocked.limit).toBe(2);
  });

  it("hashes IPs with a salt and never returns the raw address", () => {
    const hashed = hashIp("203.0.113.5", "salt-a");
    expect(hashed).not.toContain("203.0.113.5");
    expect(hashed).toMatch(/^[a-f0-9]{24}$/);
    expect(hashIp("203.0.113.5", "salt-a")).toBe(hashed);
    expect(hashIp("203.0.113.5", "salt-b")).not.toBe(hashed);
    expect(hashIp("203.0.113.6", "salt-a")).not.toBe(hashed);
  });

  it("takes the first forwarded hop and falls back to x-real-ip", () => {
    expect(
      getClientIp(
        new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }),
      ),
    ).toBe("198.51.100.1");
    expect(getClientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe(
      "198.51.100.2",
    );
    expect(getClientIp(new Headers())).toBe("unknown");
  });

  it("fails closed in production without shared state instead of using per-instance memory", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("KV_REST_API_URL", "");
    vi.stubEnv("KV_REST_API_TOKEN", "");
    vi.stubEnv("NODE_ENV", "production");

    expect(hasSharedState()).toBe(false);
    expect(() => createSharedState()).toThrow(SharedStateUnavailableError);
    await expect(
      checkRateLimit("test", "ip-hash", { limit: 2, windowSeconds: 600 }),
    ).rejects.toBeInstanceOf(SharedStateUnavailableError);

    vi.stubEnv("NODE_ENV", "test");
    expect(createSharedState()).toBeDefined();
  });

  it("uses Postgres for shared state and storage when DATABASE_URL is configured", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("KV_REST_API_URL", "");
    vi.stubEnv("KV_REST_API_TOKEN", "");
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("DATABASE_URL", "postgresql://user:pass@example.invalid:6543/postgres");
    vi.stubEnv("NODE_ENV", "production");

    expect(hasSharedState()).toBe(true);
    expect(createSharedState()).toBeDefined();
    expect(getStorage()).toBeDefined();
  });
});

describe("daily LLM budget guard", () => {
  it("rounds USD to six decimal places and keys by UTC day", () => {
    expect(roundUsd(0.1234567)).toBe(0.123457);
    expect(roundUsd(0.0000001, "up")).toBe(0.000001);
    expect(roundUsd(-1)).toBe(0);
    expect(roundUsd(Number.NaN)).toBe(0);
    const date = new Date("2026-12-20T23:30:00Z");
    expect(budgetDateKey(date)).toBe("2026-12-20");
    expect(budgetKey(date)).toBe("llm:budget:2026-12-20");
    const untilMidnight = secondsUntilUtcMidnight(date);
    expect(untilMidnight).toBe(1800);
  });

  it("reserves atomically, denies over-budget calls, and reconciles to actual cost", async () => {
    const now = new Date("2026-12-20T12:00:00Z");
    const first = await reserveBudget(1.5, 5, now);
    expect(first.allowed).toBe(true);
    expect(first.spentUsd).toBeCloseTo(1.5, 6);

    const second = await reserveBudget(3, 5, now);
    expect(second.allowed).toBe(true);
    expect(second.spentUsd).toBeCloseTo(4.5, 6);

    const denied = await reserveBudget(0.75, 5, now);
    expect(denied.allowed).toBe(false);
    expect(denied.spentUsd).toBeCloseTo(4.5, 6);

    await reconcileBudget(first.key, 1.5, 0.42);
    expect(getMemoryRedisValue(first.key)).toBeCloseTo(3.42, 6);

    // Actual cost of zero (failed call) releases the full reservation.
    await reconcileBudget(first.key, 3, 0);
    expect(getMemoryRedisValue(first.key)).toBeCloseTo(0.42, 6);
  });

  it("keeps the full reservation when no usage is reported", async () => {
    const now = new Date("2026-12-20T12:00:00Z");
    const reservation = await reserveBudget(0.2, 5, now);
    // Caller receives null actual cost and skips reconciliation.
    expect(getMemoryRedisValue(reservation.key)).toBeCloseTo(0.2, 6);
  });
});

const SAMPLE_WORKLOAD: Workload = {
  lines: [
    {
      id: "line-1",
      provider: "openai",
      modelId: "gpt-6.3-astra",
      requestsPerMonth: 40_000,
      inputTokensPerRequest: 1_500,
      outputTokensPerRequest: 400,
      taskType: "chat",
      qualityRequirement: "good-enough",
      repeatedPrefixShare: 0.6,
      batchEligibleShare: 0.2,
    },
  ],
};

describe("storage row mapping and configuration", () => {
  const results = analyzeWorkload(SAMPLE_WORKLOAD);

  it("accepts a well-formed results object and rejects corrupt ones", () => {
    expect(isReportResult(results)).toBe(true);
    expect(isReportResult(null)).toBe(false);
    expect(isReportResult({ ...results, totals: {} })).toBe(false);
    expect(isReportResult({ ...results, leverTotals: {} })).toBe(false);
    expect(
      isReportResult({ ...results, totals: { ...results.totals, monthlySavings: "a lot" } }),
    ).toBe(false);
  });

  it("maps valid rows and drops rows with invalid workloads or results", () => {
    const valid = mapReportRow({
      slug: "abcdefghij",
      workload: SAMPLE_WORKLOAD,
      results,
      catalog_checked_at: "2026-12-20",
      created_at: "2026-12-20T10:00:00.000Z",
    });
    expect(valid).not.toBeNull();
    expect(valid?.engineVersion).toBe(ENGINE_VERSION);
    expect(valid?.createdAt).toBe("2026-12-20T10:00:00.000Z");

    expect(
      mapReportRow({
        slug: "abcdefghij",
        workload: { lines: [] },
        results,
      }),
    ).toBeNull();
    expect(
      mapReportRow({
        slug: "abcdefghij",
        workload: SAMPLE_WORKLOAD,
        results: { nonsense: true },
      }),
    ).toBeNull();
  });

  it("uses in-memory storage outside production and fails loudly in production without a database", () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("SUPABASE_DB_URL", "");
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => getStorage()).toThrow(StorageUnavailableError);

    vi.stubEnv("NODE_ENV", "test");
    expect(getStorage()).toBeDefined();
  });

  it("normalises Postgres Date columns in report rows", () => {
    const mapped = mapReportRow({
      slug: "abcdefghij",
      workload: SAMPLE_WORKLOAD,
      results,
      catalog_checked_at: new Date("2026-12-20T00:00:00.000Z"),
      created_at: new Date("2026-12-20T10:00:00.000Z"),
    });
    expect(mapped?.catalogCheckedAt).toBe("2026-12-20");
    expect(mapped?.createdAt).toBe("2026-12-20T10:00:00.000Z");
  });
});
