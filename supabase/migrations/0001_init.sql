-- TokenTrim initial schema
-- Run in the Supabase SQL editor or with `supabase db push`.
--
-- Security model: all access goes through Next.js route handlers using the
-- service-role key. Row Level Security is enabled on every table with no
-- anon/authenticated policies, so the public API key can read nothing.
-- "reports" is deliberately PII-free: workload + engine results only. Leads
-- live in a separate table and are never exposed by the public report page.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Public, PII-free report snapshots served at /r/[slug]
-- ---------------------------------------------------------------------------
create table if not exists public.reports (
  slug text primary key,
  workload jsonb not null,
  results jsonb not null,
  engine_version text not null,
  catalog_checked_at date not null,
  created_at timestamptz not null default now(),
  constraint reports_slug_format check (slug ~ '^[A-Za-z0-9_-]{10,24}$')
);

create index if not exists reports_created_at_idx on public.reports (created_at desc);

alter table public.reports enable row level security;

-- No policies: service role bypasses RLS; anon/authenticated see nothing.

-- ---------------------------------------------------------------------------
-- Private leads captured from report / call / price-drop forms
-- ---------------------------------------------------------------------------
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  email text not null check (
    char_length(email) between 3 and 254 and position('@' in email) > 1
  ),
  company text check (company is null or char_length(company) <= 120),
  role text check (role is null or char_length(role) <= 120),
  spend_band text check (
    spend_band is null or spend_band in (
      'Under $500/mo',
      '$500–$2,000/mo',
      '$2,000–$10,000/mo',
      '$10,000–$50,000/mo',
      'Over $50,000/mo',
      'Not sure'
    )
  ),
  intent text not null check (intent in ('report', 'meterline-call', 'price-drop')),
  report_slug text references public.reports (slug) on delete set null,
  ip_hash text check (ip_hash is null or char_length(ip_hash) <= 64),
  created_at timestamptz not null default now()
);

create index if not exists leads_created_at_idx on public.leads (created_at desc);
create index if not exists leads_intent_idx on public.leads (intent, created_at desc);
create index if not exists leads_email_idx on public.leads (email);

alter table public.leads enable row level security;

-- No policies: service role only.

-- ---------------------------------------------------------------------------
-- LLM call audit log (token spend guard + abuse review)
-- ---------------------------------------------------------------------------
create table if not exists public.llm_calls (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  model text not null,
  status text not null check (
    status in ('ok', 'invalid_output', 'no_workload', 'budget_exceeded', 'ai_timeout', 'provider_error')
  ),
  input_chars integer not null check (input_chars >= 0),
  estimated_cost_usd numeric(12, 6) not null default 0,
  actual_cost_usd numeric(12, 6),
  prompt_tokens integer,
  completion_tokens integer,
  latency_ms integer
);

create index if not exists llm_calls_created_at_idx on public.llm_calls (created_at desc);

alter table public.llm_calls enable row level security;

-- No policies: service role only.

-- ---------------------------------------------------------------------------
-- Shared rate-limit windows and daily LLM budget counters.
-- Used when DATABASE_URL is configured instead of Upstash Redis. Rows are
-- updated atomically with INSERT ... ON CONFLICT so concurrent Lambda
-- instances share one counter; expires_at makes old windows reclaimable.
-- ---------------------------------------------------------------------------
create table if not exists public.shared_counters (
  key text primary key,
  value double precision not null default 0 check (value >= 0),
  expires_at timestamptz
);

create index if not exists shared_counters_expires_at_idx
  on public.shared_counters (expires_at)
  where expires_at is not null;

alter table public.shared_counters enable row level security;

-- No policies: service role / direct Postgres connection only.
