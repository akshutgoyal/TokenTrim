import { createHash } from "node:crypto";
import { createRedis } from "./redis";
import { getConfig } from "./config";

export interface RateLimitRule {
  limit: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

/** First x-forwarded-for hop (set by Vercel's edge), else x-real-ip. */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

/** Store only a salted hash of the IP, never the raw address. */
export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 24);
}

export function hashClientIp(headers: Headers): string {
  const config = getConfig();
  return hashIp(getClientIp(headers), config.ipHashSalt);
}

/** Fixed-window counter per bucket + identifier. */
export async function checkRateLimit(
  bucket: string,
  identifier: string,
  rule: RateLimitRule,
): Promise<RateLimitResult> {
  // One counter per rule: the burst and daily windows must not share a key,
  // or the shorter TTL would erase the longer window's count.
  const key = `ratelimit:${bucket}:${rule.limit}:${rule.windowSeconds}:${identifier}`;
  const redis = createRedis();
  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, rule.windowSeconds);
  }
  if (count > rule.limit) {
    const ttl = await redis.ttl(key);
    return {
      success: false,
      limit: rule.limit,
      remaining: 0,
      retryAfterSeconds: Math.max(1, ttl > 0 ? ttl : rule.windowSeconds),
    };
  }
  return {
    success: true,
    limit: rule.limit,
    remaining: Math.max(0, rule.limit - count),
    retryAfterSeconds: 0,
  };
}

/** Apply several rules (e.g. burst + daily) in order; stops at the first failure. */
export async function enforceRateLimits(
  bucket: string,
  identifier: string,
  rules: readonly RateLimitRule[],
): Promise<RateLimitResult> {
  let last: RateLimitResult = {
    success: true,
    limit: 0,
    remaining: 0,
    retryAfterSeconds: 0,
  };
  for (const rule of rules) {
    last = await checkRateLimit(bucket, identifier, rule);
    if (!last.success) return last;
  }
  return last;
}
