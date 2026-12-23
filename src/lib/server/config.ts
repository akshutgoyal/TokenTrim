/**
 * Server-only configuration, resolved at call time from environment variables.
 * Never import this module from a client component.
 */

export type IntakeProvider = "openai" | "bedrock";

export interface ServerConfig {
  intakeProvider: IntakeProvider;
  openaiApiKey: string;
  openaiBaseUrl: string;
  intakeModel: string;
  bedrockRegion: string;
  bedrockEndpointUrl: string;
  llmEnabled: boolean;
  llmDailyBudgetUsd: number;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  databaseUrl: string;
  upstashUrl: string;
  upstashToken: string;
  resendApiKey: string;
  emailFrom: string;
  leadNotifyEmail: string;
  siteUrl: string;
  ipHashSalt: string;
  nodeEnv: string;
}

/** Hard ceiling for the LLM budget, regardless of environment overrides. */
export const HARD_DAILY_BUDGET_USD = 5;
export const DEFAULT_INTAKE_PROVIDER: IntakeProvider = "openai";
export const DEFAULT_INTAKE_MODEL = "gpt-6-luna";
export const DEFAULT_BEDROCK_MODEL_ID = "global.anthropic.claude-sonnet-5-6";
export const DEFAULT_BEDROCK_REGION = "ap-south-1";

function resolveIntakeProvider(): IntakeProvider {
  const raw = (process.env.INTAKE_PROVIDER ?? "").trim().toLowerCase();
  return raw === "bedrock" ? "bedrock" : DEFAULT_INTAKE_PROVIDER;
}

function trimTrailingSlash(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

function resolveSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit && explicit.trim()) return trimTrailingSlash(explicit);
  const vercel =
    process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  if (vercel && vercel.trim()) {
    return `https://${vercel.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return "http://localhost:3000";
}

function resolveDailyBudget(): number {
  const raw = Number(process.env.LLM_DAILY_BUDGET_USD ?? HARD_DAILY_BUDGET_USD);
  if (!Number.isFinite(raw) || raw <= 0) return HARD_DAILY_BUDGET_USD;
  // Never allow configuration to raise the cap above the published $5/day.
  return Math.min(raw, HARD_DAILY_BUDGET_USD);
}

export function getConfig(): ServerConfig {
  const intakeProvider = resolveIntakeProvider();
  const openaiApiKey = (process.env.OPENAI_API_KEY ?? "").trim();
  const bedrockRegion =
    (
      process.env.BEDROCK_REGION ||
      process.env.AWS_REGION ||
      process.env.AWS_DEFAULT_REGION ||
      ""
    ).trim() || DEFAULT_BEDROCK_REGION;
  const intakeModel =
    intakeProvider === "bedrock"
      ? (process.env.BEDROCK_MODEL_ID ?? "").trim() || DEFAULT_BEDROCK_MODEL_ID
      : (process.env.INTAKE_MODEL ?? "").trim() || DEFAULT_INTAKE_MODEL;
  const providerConfigured =
    intakeProvider === "bedrock" ? true : openaiApiKey.length > 0;
  return {
    intakeProvider,
    openaiApiKey,
    openaiBaseUrl: trimTrailingSlash(
      (process.env.OPENAI_BASE_URL ?? "").trim() ||
        "https://api.openai.com/v1",
    ),
    intakeModel,
    bedrockRegion,
    bedrockEndpointUrl: (process.env.BEDROCK_ENDPOINT_URL ?? "").trim(),
    llmEnabled: process.env.LLM_ENABLED !== "false" && providerConfigured,
    llmDailyBudgetUsd: resolveDailyBudget(),
    supabaseUrl: trimTrailingSlash(
      process.env.SUPABASE_URL ??
        process.env.NEXT_PUBLIC_SUPABASE_URL ??
        "",
    ),
    supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim(),
    databaseUrl: (
      process.env.DATABASE_URL ??
      process.env.SUPABASE_DB_URL ??
      ""
    ).trim(),
    upstashUrl: trimTrailingSlash(
      process.env.UPSTASH_REDIS_REST_URL ??
        process.env.KV_REST_API_URL ??
        "",
    ),
    upstashToken: (
      process.env.UPSTASH_REDIS_REST_TOKEN ??
      process.env.KV_REST_API_TOKEN ??
      ""
    ).trim(),
    resendApiKey: (process.env.RESEND_API_KEY ?? "").trim(),
    emailFrom:
      (process.env.EMAIL_FROM ?? "").trim() ||
      "TokenTrim <onboarding@resend.dev>",
    leadNotifyEmail: (process.env.LEAD_NOTIFY_EMAIL ?? "").trim(),
    siteUrl: resolveSiteUrl(),
    ipHashSalt:
      (process.env.IP_HASH_SALT ?? "").trim() || "tokentrim-local-dev-salt",
    nodeEnv: process.env.NODE_ENV ?? "development",
  };
}

export function hasSupabaseConfig(config: ServerConfig = getConfig()): boolean {
  return Boolean(config.supabaseUrl && config.supabaseServiceRoleKey);
}

/** A direct Postgres URL (Supabase pooler or any Postgres) backs storage + shared state. */
export function hasDatabaseConfig(config: ServerConfig = getConfig()): boolean {
  return Boolean(config.databaseUrl);
}

export function hasUpstashConfig(config: ServerConfig = getConfig()): boolean {
  return Boolean(config.upstashUrl && config.upstashToken);
}
