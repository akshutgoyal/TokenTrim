/**
 * Tiny Redis abstraction over Upstash's REST API.
 *
 * Upstash is used for two things that must hold across serverless instances:
 * per-IP rate limits and the atomic daily LLM budget. When Upstash is not
 * configured we fall back to an in-process store in local development/tests
 * only; production refuses to create a Redis client so neither rate limits nor
 * the $5/day cap can silently degrade to per-instance accounting.
 */

import { getConfig, hasUpstashConfig } from "./config";

export interface BudgetReservation {
  allowed: boolean;
  /** Total reserved for the day after this call (or the current total if denied). */
  value: number;
}

export interface RedisBackend {
  incr(key: string): Promise<number>;
  incrByFloat(key: string, delta: number): Promise<number>;
  expire(key: string, seconds: number): Promise<void>;
  ttl(key: string): Promise<number>;
  /** Atomically add `amount` if the result stays within `limit`; TTL in seconds. */
  reserveBudget(
    key: string,
    amount: number,
    limit: number,
    ttlSeconds: number,
  ): Promise<BudgetReservation>;
}

const RESERVE_SCRIPT = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local amount = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local next = current + amount
if next > limit then
  return {0, tostring(current)}
end
redis.call('INCRBYFLOAT', KEYS[1], ARGV[1])
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[3]))
return {1, tostring(next)}
`;

/* ------------------------------------------------------------------ */
/* Upstash REST backend                                                */
/* ------------------------------------------------------------------ */

class UpstashBackend implements RedisBackend {
  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  private async command<T>(body: unknown[]): Promise<T> {
    const response = await fetch(this.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5_000),
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`Upstash command failed with HTTP ${response.status}`);
    }
    const payload = (await response.json()) as { result?: unknown; error?: string };
    if (payload.error) {
      throw new Error(`Upstash error: ${payload.error}`);
    }
    return payload.result as T;
  }

  async incr(key: string): Promise<number> {
    const result = await this.command<number>(["INCR", key]);
    return Number(result);
  }

  async incrByFloat(key: string, delta: number): Promise<number> {
    const result = await this.command<string>([
      "INCRBYFLOAT",
      key,
      String(delta),
    ]);
    return Number(result);
  }

  async expire(key: string, seconds: number): Promise<void> {
    await this.command(["EXPIRE", key, String(seconds)]);
  }

  async ttl(key: string): Promise<number> {
    const result = await this.command<number>(["TTL", key]);
    return Number(result);
  }

  async reserveBudget(
    key: string,
    amount: number,
    limit: number,
    ttlSeconds: number,
  ): Promise<BudgetReservation> {
    const result = await this.command<[number, string]>([
      "EVAL",
      RESERVE_SCRIPT,
      "1",
      key,
      String(amount),
      String(limit),
      String(ttlSeconds),
    ]);
    if (!Array.isArray(result) || result.length < 2) {
      throw new Error("Upstash returned an unexpected EVAL result");
    }
    return {
      allowed: Number(result[0]) === 1,
      value: Number(result[1]),
    };
  }
}

/* ------------------------------------------------------------------ */
/* In-process backend for development and tests                        */
/* ------------------------------------------------------------------ */

interface MemoryEntry {
  value: number;
  expiresAt: number | null;
}

interface MemoryStore {
  data: Map<string, MemoryEntry>;
}

const globalStore = globalThis as unknown as {
  __tokentrimMemoryRedis?: MemoryStore;
};

function memoryStore(): MemoryStore {
  globalStore.__tokentrimMemoryRedis ??= { data: new Map() };
  return globalStore.__tokentrimMemoryRedis;
}

/** Test helper: clear the in-process Redis stand-in. */
export function resetMemoryRedis(): void {
  memoryStore().data.clear();
}

/** Test helper: read a numeric value from the in-process Redis stand-in. */
export function getMemoryRedisValue(key: string): number | null {
  const entry = memoryStore().data.get(key);
  if (!entry) return null;
  if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
    memoryStore().data.delete(key);
    return null;
  }
  return entry.value;
}

class MemoryBackend implements RedisBackend {
  private read(key: string): MemoryEntry | undefined {
    const store = memoryStore().data;
    const entry = store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      store.delete(key);
      return undefined;
    }
    return entry;
  }

  async incr(key: string): Promise<number> {
    const entry = this.read(key);
    const next = (entry?.value ?? 0) + 1;
    memoryStore().data.set(key, {
      value: next,
      expiresAt: entry?.expiresAt ?? null,
    });
    return next;
  }

  async incrByFloat(key: string, delta: number): Promise<number> {
    const entry = this.read(key);
    const next = (entry?.value ?? 0) + delta;
    if (next <= 0) {
      memoryStore().data.delete(key);
      return 0;
    }
    memoryStore().data.set(key, {
      value: next,
      expiresAt: entry?.expiresAt ?? null,
    });
    return next;
  }

  async expire(key: string, seconds: number): Promise<void> {
    const entry = this.read(key);
    if (!entry) return;
    entry.expiresAt = Date.now() + seconds * 1000;
  }

  async ttl(key: string): Promise<number> {
    const entry = this.read(key);
    if (!entry) return -2;
    if (entry.expiresAt === null) return -1;
    return Math.max(1, Math.ceil((entry.expiresAt - Date.now()) / 1000));
  }

  async reserveBudget(
    key: string,
    amount: number,
    limit: number,
    ttlSeconds: number,
  ): Promise<BudgetReservation> {
    const entry = this.read(key);
    const current = entry?.value ?? 0;
    const next = current + amount;
    if (next > limit + 1e-9) {
      return { allowed: false, value: current };
    }
    memoryStore().data.set(key, {
      value: next,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
    return { allowed: true, value: next };
  }
}

/* ------------------------------------------------------------------ */
/* Factory                                                             */
/* ------------------------------------------------------------------ */

export function hasSharedRedis(): boolean {
  return hasUpstashConfig();
}

export class RedisUnavailableError extends Error {
  readonly code = "redis_unavailable";

  constructor() {
    super("Shared Redis is not configured on this deployment.");
    this.name = "RedisUnavailableError";
  }
}

export function createRedis(): RedisBackend {
  const config = getConfig();
  if (hasUpstashConfig(config)) {
    return new UpstashBackend(config.upstashUrl, config.upstashToken);
  }
  // In production the in-process store would give every serverless instance
  // its own rate-limit counters and budget, so refuse instead of degrading.
  if (config.nodeEnv === "production") {
    throw new RedisUnavailableError();
  }
  return new MemoryBackend();
}
