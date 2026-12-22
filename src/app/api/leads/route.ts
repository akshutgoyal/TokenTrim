import { NextResponse } from "next/server";
import { leadRequestSchema } from "@/lib/schema/lead";
import { getConfig } from "@/lib/server/config";
import { jsonError, readJsonBody } from "@/lib/server/http";
import {
  enforceRateLimits,
  hashClientIp,
  type RateLimitRule,
} from "@/lib/server/rate-limit";
import {
  StorageUnavailableError,
  getStorage,
  type StoredReport,
} from "@/lib/server/storage";
import { buildLeadEmail, sendEmailWithResend } from "@/lib/server/email";

/**
 * POST /api/leads — store a lead, then send a transactional email with the
 * report link. The lead is stored before email is attempted so a Resend
 * outage never loses a lead; the response reports whether email went out.
 */

const LEAD_RATE_RULES: readonly RateLimitRule[] = [
  { limit: 5, windowSeconds: 10 * 60 },
  { limit: 20, windowSeconds: 24 * 60 * 60 },
];

const MAX_BODY_BYTES = 8_192;

export async function POST(request: Request): Promise<NextResponse> {
  const config = getConfig();

  const raw = await readJsonBody(request, MAX_BODY_BYTES);
  if (!raw.ok) {
    return jsonError(
      raw.reason === "too_large" ? 413 : 400,
      "invalid_request",
      raw.reason === "too_large"
        ? "That request is too large."
        : "Send a JSON body with your details.",
    );
  }

  const parsed = leadRequestSchema.safeParse(raw.body);
  if (!parsed.success) {
    const emailIssue = parsed.error.issues.find(
      (issue) => issue.path[0] === "email",
    );
    const issue = emailIssue ?? parsed.error.issues[0];
    return jsonError(
      400,
      "invalid_request",
      issue?.message ?? "Check the form and try again.",
    );
  }
  const data = parsed.data;

  // Honeypot: pretend success to bots without storing or emailing anything.
  if (data.website && data.website.trim() !== "") {
    return NextResponse.json({ ok: true, emailSent: false, reportPath: null });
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
        "Saving your details isn’t configured on this deployment yet.",
      );
    }
    throw error;
  }

  const ipHash = hashClientIp(request.headers);
  try {
    const limit = await enforceRateLimits("leads", ipHash, LEAD_RATE_RULES);
    if (!limit.success) {
      return jsonError(
        429,
        "rate_limited",
        "Too many requests from this connection. Please wait a few minutes and try again.",
        { "Retry-After": String(limit.retryAfterSeconds) },
      );
    }
  } catch (error) {
    console.error("[tokentrim] lead rate-limit check failed", error);
    return jsonError(
      503,
      "rate_limit_unavailable",
      "We couldn’t save your details right now. Please try again shortly.",
    );
  }

  let report: StoredReport | null = null;
  try {
    if (data.reportSlug) {
      report = await storage.getReport(data.reportSlug);
      if (!report) {
        return jsonError(
          400,
          "invalid_report",
          "That report link doesn’t exist any more. Recalculate your report and try again.",
        );
      }
    }
    await storage.createLead({
      email: data.email,
      company: data.company ? data.company : null,
      role: data.role ? data.role : null,
      spendBand: data.spendBand ?? null,
      intent: data.intent,
      reportSlug: data.reportSlug ?? null,
      ipHash,
    });
  } catch (error) {
    console.error("[tokentrim] failed to store lead", error);
    return jsonError(
      503,
      "storage_error",
      "We couldn’t save your details right now. Please try again.",
    );
  }

  const message = buildLeadEmail({
    intent: data.intent,
    siteUrl: config.siteUrl,
    reportPath: report ? `/r/${report.slug}` : null,
    totals: report ? report.results.totals : null,
  });
  const send = await sendEmailWithResend(message, data.email, config);
  if (!send.sent) {
    console.warn(`[tokentrim] lead stored but email not sent: ${send.error}`);
  }

  return NextResponse.json({
    ok: true,
    emailSent: send.sent,
    reportPath: report ? `/r/${report.slug}` : null,
  });
}
