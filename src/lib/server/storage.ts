/**
 * Persistence layer: reports (public, PII-free), leads (private) and LLM call
 * logs. When DATABASE_URL is configured the server queries Postgres directly
 * (the Supabase transaction pooler works well from Lambda); otherwise it can
 * use the Supabase REST API with a server-only service-role key. Outside
 * production (local dev and tests) an in-process store is used instead so the
 * app works without credentials; in production a missing database fails loudly
 * rather than silently losing data.
 */

import { createClient } from "@supabase/supabase-js";
import { nanoid } from "nanoid";
import { PRICING_CHECKED_DATE } from "../catalog/models";
import type { Workload } from "../engine/types";
import type { ReportResult } from "../engine/types";
import type { LeadIntent } from "../api";
import { workloadSchema } from "../schema/workload";
import { getConfig, hasDatabaseConfig, hasSupabaseConfig } from "./config";
import { getPgPool } from "./db";

export interface StoredReport {
  slug: string;
  workload: Workload;
  results: ReportResult;
  engineVersion: string;
  catalogCheckedAt: string;
  createdAt: string;
}

export interface LeadRecord {
  email: string;
  company: string | null;
  role: string | null;
  spendBand: string | null;
  intent: LeadIntent;
  reportSlug: string | null;
  ipHash: string | null;
}

export interface LlmCallRecord {
  model: string;
  status: string;
  inputChars: number;
  estimatedCostUsd: number;
  actualCostUsd: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  latencyMs: number | null;
}

export interface CreateReportInput {
  slug: string;
  workload: Workload;
  results: ReportResult;
  catalogCheckedAt: string;
}

export interface Storage {
  createReport(input: CreateReportInput): Promise<StoredReport>;
  getReport(slug: string): Promise<StoredReport | null>;
  createLead(lead: LeadRecord): Promise<void>;
  logLlmCall(call: LlmCallRecord): Promise<void>;
}

export class SlugCollisionError extends Error {
  constructor(slug: string) {
    super(`Report slug already exists: ${slug}`);
    this.name = "SlugCollisionError";
  }
}

export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageError";
  }
}

export class StorageUnavailableError extends Error {
  readonly code = "storage_unavailable";
  constructor() {
    super("Report storage is not configured on this deployment.");
    this.name = "StorageUnavailableError";
  }
}

/* ------------------------------------------------------------------ */
/* Row validation                                                      */
/* ------------------------------------------------------------------ */

const NUMERIC_TOTALS = [
  "currentMonthlyCost",
  "optimizedMonthlyCost",
  "monthlySavings",
  "annualSavings",
  "savingsRate",
] as const;

const LEVER_KEYS = [
  "downgrade",
  "caching",
  "batch",
  "routing",
  "committed-capacity",
] as const;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Light shape check so a malformed row can never crash the report page. */
export function isReportResult(value: unknown): value is ReportResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.engineVersion !== "string") return false;
  if (!Array.isArray(candidate.lines)) return false;
  const totals = candidate.totals as Record<string, unknown> | undefined;
  if (!totals || typeof totals !== "object") return false;
  for (const key of NUMERIC_TOTALS) {
    if (!isFiniteNumber(totals[key])) return false;
  }
  const leverTotals = candidate.leverTotals as Record<string, unknown> | undefined;
  if (!leverTotals || typeof leverTotals !== "object") return false;
  for (const key of LEVER_KEYS) {
    if (!isFiniteNumber(leverTotals[key])) return false;
  }
  const assumptions = candidate.assumptions as Record<string, unknown> | undefined;
  if (!assumptions || typeof assumptions !== "object") return false;
  if (!Array.isArray(assumptions.leverOrder)) return false;
  return true;
}

function toIsoTimestamp(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

function toDateOnly(value: unknown): string | null {
  if (typeof value === "string" && value.length >= 10) return value.slice(0, 10);
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return null;
}

function pgErrorCode(error: unknown): string | undefined {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

/** Convert a `reports` row into a StoredReport, or null if it is corrupt. */
export function mapReportRow(row: unknown): StoredReport | null {
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  if (typeof record.slug !== "string" || record.slug.length === 0) return null;
  const workload = workloadSchema.safeParse(record.workload);
  if (!workload.success) return null;
  if (!isReportResult(record.results)) return null;
  const createdAt = toIsoTimestamp(record.created_at);
  const checkedAt = toDateOnly(record.catalog_checked_at) ?? PRICING_CHECKED_DATE;
  return {
    slug: record.slug,
    workload: workload.data,
    results: record.results,
    engineVersion: record.results.engineVersion,
    catalogCheckedAt: checkedAt,
    createdAt,
  };
}

/* ------------------------------------------------------------------ */
/* Direct Postgres adapter                                             */
/* ------------------------------------------------------------------ */

interface PgReportRow {
  slug: string;
  workload: unknown;
  results: unknown;
  engine_version: string;
  catalog_checked_at: string | Date;
  created_at: string | Date;
}

interface PgCreatedAtRow {
  created_at: string | Date;
}

function createPostgresStorage(): Storage {
  return {
    async createReport(input) {
      try {
        const { rows } = await getPgPool().query<PgCreatedAtRow>(
          `insert into public.reports
             (slug, workload, results, engine_version, catalog_checked_at)
           values ($1, $2::jsonb, $3::jsonb, $4, $5)
           returning created_at`,
          [
            input.slug,
            JSON.stringify(input.workload),
            JSON.stringify(input.results),
            input.results.engineVersion,
            input.catalogCheckedAt,
          ],
        );
        return {
          slug: input.slug,
          workload: input.workload,
          results: input.results,
          engineVersion: input.results.engineVersion,
          catalogCheckedAt: input.catalogCheckedAt,
          createdAt: toIsoTimestamp(rows[0]?.created_at),
        };
      } catch (error) {
        if (pgErrorCode(error) === "23505") {
          throw new SlugCollisionError(input.slug);
        }
        throw new StorageError(errorMessage(error, "Postgres insert failed"));
      }
    },

    async getReport(slug) {
      try {
        const { rows } = await getPgPool().query<PgReportRow>(
          `select slug, workload, results, engine_version,
                  catalog_checked_at, created_at
             from public.reports
            where slug = $1`,
          [slug],
        );
        if (!rows[0]) return null;
        return mapReportRow(rows[0]);
      } catch (error) {
        throw new StorageError(errorMessage(error, "Postgres select failed"));
      }
    },

    async createLead(lead) {
      try {
        await getPgPool().query(
          `insert into public.leads
             (email, company, role, spend_band, intent, report_slug, ip_hash)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [
            lead.email,
            lead.company,
            lead.role,
            lead.spendBand,
            lead.intent,
            lead.reportSlug,
            lead.ipHash,
          ],
        );
      } catch (error) {
        throw new StorageError(errorMessage(error, "Postgres lead insert failed"));
      }
    },

    async logLlmCall(call) {
      try {
        await getPgPool().query(
          `insert into public.llm_calls
             (model, status, input_chars, estimated_cost_usd, actual_cost_usd,
              prompt_tokens, completion_tokens, latency_ms)
           values ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            call.model,
            call.status,
            call.inputChars,
            call.estimatedCostUsd,
            call.actualCostUsd,
            call.promptTokens,
            call.completionTokens,
            call.latencyMs,
          ],
        );
      } catch (error) {
        throw new StorageError(errorMessage(error, "Postgres LLM log failed"));
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Supabase adapter                                                    */
/* ------------------------------------------------------------------ */

function createSupabaseStorage(url: string, serviceKey: string): Storage {
  const client = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async createReport(input) {
      const { data, error } = await client
        .from("reports")
        .insert({
          slug: input.slug,
          workload: input.workload,
          results: input.results,
          engine_version: input.results.engineVersion,
          catalog_checked_at: input.catalogCheckedAt,
        })
        .select("created_at")
        .single();
      if (error) {
        if (error.code === "23505") throw new SlugCollisionError(input.slug);
        throw new StorageError(error.message);
      }
      const row = data as { created_at?: unknown } | null;
      return {
        slug: input.slug,
        workload: input.workload,
        results: input.results,
        engineVersion: input.results.engineVersion,
        catalogCheckedAt: input.catalogCheckedAt,
        createdAt:
          row && typeof row.created_at === "string"
            ? row.created_at
            : new Date().toISOString(),
      };
    },

    async getReport(slug) {
      const { data, error } = await client
        .from("reports")
        .select(
          "slug, workload, results, engine_version, catalog_checked_at, created_at",
        )
        .eq("slug", slug)
        .maybeSingle();
      if (error) throw new StorageError(error.message);
      if (!data) return null;
      return mapReportRow(data);
    },

    async createLead(lead) {
      const { error } = await client.from("leads").insert({
        email: lead.email,
        company: lead.company,
        role: lead.role,
        spend_band: lead.spendBand,
        intent: lead.intent,
        report_slug: lead.reportSlug,
        ip_hash: lead.ipHash,
      });
      if (error) throw new StorageError(error.message);
    },

    async logLlmCall(call) {
      const { error } = await client.from("llm_calls").insert({
        model: call.model,
        status: call.status,
        input_chars: call.inputChars,
        estimated_cost_usd: call.estimatedCostUsd,
        actual_cost_usd: call.actualCostUsd,
        prompt_tokens: call.promptTokens,
        completion_tokens: call.completionTokens,
        latency_ms: call.latencyMs,
      });
      if (error) throw new StorageError(error.message);
    },
  };
}

/* ------------------------------------------------------------------ */
/* In-process adapter (dev and tests only)                             */
/* ------------------------------------------------------------------ */

interface MemoryStorageState {
  reports: Map<string, StoredReport>;
  leads: Array<LeadRecord & { id: string; createdAt: string }>;
  llmCalls: Array<LlmCallRecord & { id: string; createdAt: string }>;
}

const globalStore = globalThis as unknown as {
  __tokentrimMemoryStorage?: MemoryStorageState;
};

function memoryState(): MemoryStorageState {
  globalStore.__tokentrimMemoryStorage ??= {
    reports: new Map(),
    leads: [],
    llmCalls: [],
  };
  return globalStore.__tokentrimMemoryStorage;
}

/** Test helper: wipe the in-process storage stand-in. */
export function resetMemoryStorage(): void {
  globalStore.__tokentrimMemoryStorage = {
    reports: new Map(),
    leads: [],
    llmCalls: [],
  };
}

/** Test helper: inspect leads stored by the in-process adapter. */
export function getMemoryLeads(): ReadonlyArray<
  LeadRecord & { id: string; createdAt: string }
> {
  return memoryState().leads;
}

/** Test helper: inspect LLM call logs stored by the in-process adapter. */
export function getMemoryLlmCalls(): ReadonlyArray<
  LlmCallRecord & { id: string; createdAt: string }
> {
  return memoryState().llmCalls;
}

class MemoryStorage implements Storage {
  async createReport(input: CreateReportInput): Promise<StoredReport> {
    const state = memoryState();
    if (state.reports.has(input.slug)) {
      throw new SlugCollisionError(input.slug);
    }
    const stored: StoredReport = {
      slug: input.slug,
      workload: input.workload,
      results: input.results,
      engineVersion: input.results.engineVersion,
      catalogCheckedAt: input.catalogCheckedAt,
      createdAt: new Date().toISOString(),
    };
    state.reports.set(input.slug, stored);
    return stored;
  }

  async getReport(slug: string): Promise<StoredReport | null> {
    return memoryState().reports.get(slug) ?? null;
  }

  async createLead(lead: LeadRecord): Promise<void> {
    memoryState().leads.push({
      ...lead,
      id: nanoid(12),
      createdAt: new Date().toISOString(),
    });
  }

  async logLlmCall(call: LlmCallRecord): Promise<void> {
    const state = memoryState();
    state.llmCalls.push({
      ...call,
      id: nanoid(12),
      createdAt: new Date().toISOString(),
    });
    if (state.llmCalls.length > 1000) state.llmCalls.shift();
  }
}

/* ------------------------------------------------------------------ */
/* Factory                                                             */
/* ------------------------------------------------------------------ */

export function isStorageConfigured(): boolean {
  const config = getConfig();
  return (
    hasDatabaseConfig(config) ||
    hasSupabaseConfig(config) ||
    config.nodeEnv !== "production"
  );
}

export function getStorage(): Storage {
  const config = getConfig();
  if (hasDatabaseConfig(config)) {
    return createPostgresStorage();
  }
  if (hasSupabaseConfig(config)) {
    return createSupabaseStorage(
      config.supabaseUrl,
      config.supabaseServiceRoleKey,
    );
  }
  if (config.nodeEnv !== "production") {
    return new MemoryStorage();
  }
  throw new StorageUnavailableError();
}

/**
 * Best-effort audit log for LLM calls. Never throws: a logging failure must
 * not affect the visitor's request (the budget guard already ran).
 */
export async function logLlmCallSafely(call: LlmCallRecord): Promise<void> {
  try {
    await getStorage().logLlmCall(call);
  } catch (error) {
    console.error("[tokentrim] failed to log LLM call", error);
  }
}
