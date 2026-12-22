/**
 * Shared state for things that must hold across serverless instances:
 * per-IP fixed-window rate limits and the atomic daily LLM budget.
 *
 * Two production backends are supported:
 *   - Upstash Redis REST (atomic Lua scripts, no TCP connection)
 *   - PostgreSQL (`DATABASE_URL`, e.g. the Supabase transaction pooler): an
 *     atomic INSERT ... ON CONFLICT counter table, so a deployment with a
 *     database does not need a second vendor.
 *
 * When neither is configured we fall back to an in-process store in local
 * development/tests only; production refuses to create a backend so neither
 * rate limits nor the $5/day cap can silently degrade to per-instance
 * accounting.
 */

import { getConfig, hasDatabaseConfig, hasUpstashConfig } from "./config";
import { getPgPool } from "./db";

export interface BudgetReservation {
  allowed: boolean;
  /** Total reserved for the day after this call (or the current total if denied). */
  value: number;
}

export interface WindowCounter {
  count: number;
  ttlSeconds: number;
}

export interface SharedStateBackend {
  incr(key: string): Promise<number>;
  incrByFloat(key: string, delta: number): Promise<number>;
  expire(key: string, seconds: number): Promise<void>;
  ttl(key: string): Promise<number>;
  /** Atomically increment a fixed-window counter, setting/refreshing TTL when new. */
  incrementWindow(key: string, windowSeconds: number): Promise<WindowCounter>;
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

const WINDOW_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
local ttl = redis.call('TTL', KEYS[1])
if count == 1 or ttl < 0 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return {count, ttl}
`;

/* ------------------------------------------------------------------ */
/* Upstash REST backend                                                */
/* ------------------------------------------------------------------ */

class UpstashBackend implements SharedStateBackend {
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

  async incrementWindow(
    key: string,
    windowSeconds: number,
  ): Promise<WindowCounter> {
    const result = await this.command<[number, number]>([
      "EVAL",
      WINDOW_SCRIPT,
      "1",
      key,
      String(windowSeconds),
    ]);
    if (!Array.isArray(result) || result.length < 2) {
      throw new Error("Upstash returned an unexpected window result");
    }
    return {
      count: Number(result[0]),
      ttlSeconds: Math.max(1, Number(result[1])),
    };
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
/* PostgreSQL backend                                                  */
/* ------------------------------------------------------------------ */

class PostgresBackend implements SharedStateBackend {
  async incr(key: string): Promise<number> {
    const { rows } = await getPgPool().query<{ value: number | string }>(
      `insert into public.shared_counters as sc (key, value)
       values ($1, 1)
       on conflict (key) do update set
         value = case
           when sc.expires_at is not null and sc.expires_at <= now() then 1
           else sc.value + 1
         end,
         expires_at = case
           when sc.expires_at is not null and sc.expires_at <= now() then null
           else sc.expires_at
         end
       returning value`,
      [key],
    );
    return Number(rows[0]?.value ?? 0);
  }

  async incrByFloat(key: string, delta: number): Promise<number> {
    const { rows } = await getPgPool().query<{ value: number | string }>(
      `insert into public.shared_counters as sc (key, value)
       values ($1, greatest(0, $2::double precision))
       on conflict (key) do update set
         value = case
           when sc.expires_at is not null and sc.expires_at <= now()
             then greatest(0, $2::double precision)
           else greatest(0, sc.value + $2::double precision)
         end,
         expires_at = case
           when sc.expires_at is not null and sc.expires_at <= now() then null
           else sc.expires_at
         end
       returning value`,
      [key, delta],
    );
    return Number(rows[0]?.value ?? 0);
  }

  async expire(key: string, seconds: number): Promise<void> {
    await getPgPool().query(
      `update public.shared_counters
          set expires_at = now() + make_interval(secs => $2::double precision)
        where key = $1`,
      [key, seconds],
    );
  }

  async ttl(key: string): Promise<number> {
    const { rows } = await getPgPool().query<{ ttl: number }>(
      `select case
                when expires_at is null then -1
                when expires_at <= now() then -2
                else greatest(
                  1,
                  ceil(extract(epoch from (expires_at - now())))::int
                )
              end as ttl
         from public.shared_counters
        where key = $1`,
      [key],
    );
    return rows[0] ? Number(rows[0].ttl) : -2;
  }

  async incrementWindow(
    key: string,
    windowSeconds: number,
  ): Promise<WindowCounter> {
    const { rows } = await getPgPool().query<{
      value: number | string;
      ttl_seconds: number;
    }>(
      `insert into public.shared_counters as sc (key, value, expires_at)
       values ($1, 1, now() + make_interval(secs => $2::double precision))
       on conflict (key) do update set
         value = case
           when sc.expires_at is not null and sc.expires_at <= now() then 1
           else sc.value + 1
         end,
         expires_at = case
           when sc.expires_at is not null and sc.expires_at <= now()
             then now() + make_interval(secs => $2::double precision)
           else coalesce(
             sc.expires_at,
             now() + make_interval(secs => $2::double precision)
           )
         end
       returning value,
         greatest(
           1,
           ceil(extract(epoch from (expires_at - now())))::int
         ) as ttl_seconds`,
      [key, windowSeconds],
    );
    return {
      count: Number(rows[0]?.value ?? 0),
      ttlSeconds: Math.max(1, Number(rows[0]?.ttl_seconds ?? windowSeconds)),
    };
  }

  async reserveBudget(
    key: string,
    amount: number,
    limit: number,
    ttlSeconds: number,
  ): Promise<BudgetReservation> {
    const pool = getPgPool();
    const { rows } = await pool.query<{ value: number | string }>(
      `insert into public.shared_counters as sc (key, value, expires_at)
       values ($1, $2::double precision,
               now() + make_interval(secs => $4::double precision))
       on conflict (key) do update set
         value = case
           when sc.expires_at is not null and sc.expires_at <= now()
             then $2::double precision
           else sc.value + $2::double precision
         end,
         expires_at = case
           when sc.expires_at is not null and sc.expires_at <= now()
             then now() + make_interval(secs => $4::double precision)
           else coalesce(
             sc.expires_at,
             now() + make_interval(secs => $4::double precision)
           )
         end
       where (
         case
           when sc.expires_at is not null and sc.expires_at <= now() then 0
           else sc.value
         end
       ) + $2::double precision <= $3::double precision + 1e-9
       returning value`,
      [key, amount, limit, ttlSeconds],
    );
    if (rows[0]) {
      return { allowed: true, value: Number(rows[0].value) };
    }
    const current = await pool.query<{ value: number | string }>(
      `select case
                when expires_at is not null and expires_at <= now() then 0
                else value
              end as value
         from public.shared_counters
        where key = $1`,
      [key],
    );
    return {
      allowed: false,
      value: Number(current.rows[0]?.value ?? 0),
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

class MemoryBackend implements SharedStateBackend {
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

  async incrementWindow(
    key: string,
    windowSeconds: number,
  ): Promise<WindowCounter> {
    const now = Date.now();
    const entry = this.read(key);
    const expiresAt =
      entry?.expiresAt ?? now + windowSeconds * 1000;
    const count = (entry?.value ?? 0) + 1;
    memoryStore().data.set(key, { value: count, expiresAt });
    return {
      count,
      ttlSeconds: Math.max(1, Math.ceil((expiresAt - now) / 1000)),
    };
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

export function hasSharedState(): boolean {
  return hasUpstashConfig() || hasDatabaseConfig();
}

export class SharedStateUnavailableError extends Error {
  readonly code = "shared_state_unavailable";

  constructor() {
    super("Shared state (Redis or Postgres) is not configured on this deployment.");
    this.name = "SharedStateUnavailableError";
  }
}

export function createSharedState(): SharedStateBackend {
  const config = getConfig();
  if (hasUpstashConfig(config)) {
    return new UpstashBackend(config.upstashUrl, config.upstashToken);
  }
  if (hasDatabaseConfig(config)) {
    return new PostgresBackend();
  }
  // In production the in-process store would give every serverless instance
  // its own rate-limit counters and budget, so refuse instead of degrading.
  if (config.nodeEnv === "production") {
    throw new SharedStateUnavailableError();
  }
  return new MemoryBackend();
}
