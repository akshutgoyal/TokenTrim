import { NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { createReportRequestSchema } from "@/lib/schema/workload";
import { analyzeWorkload } from "@/lib/engine/analyze";
import { PRICING_CHECKED_DATE } from "@/lib/catalog/models";
import { jsonError, readJsonBody } from "@/lib/server/http";
import {
  enforceRateLimits,
  hashClientIp,
  type RateLimitRule,
} from "@/lib/server/rate-limit";
import {
  SlugCollisionError,
  StorageUnavailableError,
  getStorage,
} from "@/lib/server/storage";

/**
 * POST /api/reports — persist a PII-free snapshot of a workload and its
 * engine results, returning the public slug. The server recomputes the
 * results from the validated workload rather than trusting client numbers.
 */

const REPORT_RATE_RULES: readonly RateLimitRule[] = [
  { limit: 20, windowSeconds: 10 * 60 },
  { limit: 100, windowSeconds: 24 * 60 * 60 },
];

const MAX_BODY_BYTES = 64 * 1024;
const MAX_SLUG_ATTEMPTS = 4;

export async function POST(request: Request): Promise<NextResponse> {
  const raw = await readJsonBody(request, MAX_BODY_BYTES);
  if (!raw.ok) {
    return jsonError(
      raw.reason === "too_large" ? 413 : 400,
      "invalid_request",
      raw.reason === "too_large"
        ? "That workload is too large to save."
        : "Send a JSON body containing your workload.",
    );
  }

  const parsed = createReportRequestSchema.safeParse(raw.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return jsonError(
      400,
      "invalid_workload",
      issue
        ? `Invalid workload (${issue.path.join(".") || "workload"}): ${issue.message}`
        : "Invalid workload.",
    );
  }

  // Resolve storage before consuming rate-limit quota, so an unconfigured
  // deployment fails cleanly and cannot burn a visitor's allowance.
  let storage: ReturnType<typeof getStorage>;
  try {
    storage = getStorage();
  } catch (error) {
    if (error instanceof StorageUnavailableError) {
      return jsonError(
        503,
        "storage_unavailable",
        "Public report links aren’t configured on this deployment yet.",
      );
    }
    throw error;
  }

  try {
    const limit = await enforceRateLimits(
      "reports",
      hashClientIp(request.headers),
      REPORT_RATE_RULES,
    );
    if (!limit.success) {
      return jsonError(
        429,
        "rate_limited",
        "Too many reports created from this connection. Please wait a few minutes and try again.",
        { "Retry-After": String(limit.retryAfterSeconds) },
      );
    }
  } catch (error) {
    console.error("[tokentrim] report rate-limit check failed", error);
    return jsonError(
      503,
      "rate_limit_unavailable",
      "Report saving is temporarily unavailable. Please try again shortly.",
    );
  }

  const workload = parsed.data.workload;
  const results = analyzeWorkload(workload);

  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
    const slug = nanoid(10);
    try {
      const stored = await storage.createReport({
        slug,
        workload,
        results,
        catalogCheckedAt: PRICING_CHECKED_DATE,
      });
      return NextResponse.json(
        { slug, path: `/r/${slug}`, createdAt: stored.createdAt },
        { status: 201 },
      );
    } catch (error) {
      if (error instanceof SlugCollisionError) continue;
      console.error("[tokentrim] failed to create report", error);
      return jsonError(
        503,
        "storage_error",
        "We couldn’t save the report right now. Please try again.",
      );
    }
  }

  return jsonError(
    503,
    "storage_error",
    "We couldn’t allocate a report link. Please try again.",
  );
}
