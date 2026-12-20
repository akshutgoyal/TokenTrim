import type { IntakeLine } from "./schema/intake";
import type { WorkloadLine } from "./engine/types";

/** Shared JSON shapes for the browser <-> route-handler boundary. */

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}

export interface IntakeResponseBody {
  lines: IntakeLine[];
  summary?: string;
  meta: {
    model: string;
  };
}

export interface CreateReportRequest {
  workload: {
    lines: WorkloadLine[];
  };
}

export interface CreateReportResponse {
  slug: string;
  path: string;
  createdAt: string;
}

export const LEAD_INTENTS = ["report", "meterline-call", "price-drop"] as const;
export type LeadIntent = (typeof LEAD_INTENTS)[number];

export const SPEND_BANDS = [
  "Under $500/mo",
  "$500–$2,000/mo",
  "$2,000–$10,000/mo",
  "$10,000–$50,000/mo",
  "Over $50,000/mo",
  "Not sure",
] as const;
export type SpendBand = (typeof SPEND_BANDS)[number];

export interface CreateLeadRequest {
  email: string;
  company?: string;
  role?: string;
  spendBand?: SpendBand;
  intent: LeadIntent;
  reportSlug?: string;
  /** Honeypot: real users leave this empty. */
  website?: string;
}

export interface CreateLeadResponse {
  ok: true;
  emailSent: boolean;
  reportPath: string | null;
}

export function errorMessageFromBody(body: unknown, fallback: string): string {
  if (
    body &&
    typeof body === "object" &&
    "error" in body &&
    body.error &&
    typeof body.error === "object" &&
    "message" in body.error &&
    typeof body.error.message === "string"
  ) {
    return body.error.message;
  }
  return fallback;
}

export function errorCodeFromBody(body: unknown): string | null {
  if (
    body &&
    typeof body === "object" &&
    "error" in body &&
    body.error &&
    typeof body.error === "object" &&
    "code" in body.error &&
    typeof body.error.code === "string"
  ) {
    return body.error.code;
  }
  return null;
}
