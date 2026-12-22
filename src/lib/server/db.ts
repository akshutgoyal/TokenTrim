/**
 * Lazy PostgreSQL pool for deployments configured with DATABASE_URL (the
 * Supabase transaction pooler URL, or any Postgres). Serverless instances keep
 * at most a few pooled connections; the pool is created on first query so
 * importing this module in tests or without a database never opens a socket.
 */

import { Pool } from "pg";
import { getConfig } from "./config";

const globalPool = globalThis as unknown as {
  __tokentrimPgPool?: { url: string; pool: Pool };
};

function shouldUseSsl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.searchParams.get("sslmode") === "disable") return false;
  const host = parsed.hostname;
  return host !== "localhost" && host !== "127.0.0.1" && host !== "::1";
}

export function getPgPool(): Pool {
  const { databaseUrl } = getConfig();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured.");
  }
  const existing = globalPool.__tokentrimPgPool;
  if (existing && existing.url === databaseUrl) return existing.pool;

  const pool = new Pool({
    connectionString: databaseUrl,
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
    ssl: shouldUseSsl(databaseUrl) ? { rejectUnauthorized: false } : undefined,
  });
  pool.on("error", (error) => {
    console.error("[tokentrim] postgres pool error", error);
  });
  globalPool.__tokentrimPgPool = { url: databaseUrl, pool };
  return pool;
}

/** Test/shutdown helper: close and forget the cached pool. */
export async function closePgPool(): Promise<void> {
  const existing = globalPool.__tokentrimPgPool;
  globalPool.__tokentrimPgPool = undefined;
  if (existing) {
    await existing.pool.end().catch(() => undefined);
  }
}
