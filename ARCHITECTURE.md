# Architecture

TokenTrim is a free LLM cost analyzer and a lead-generation asset for Meterline. A visitor describes a workload in plain English or enters it manually, reviews the extracted fields, runs a deterministic five-lever cost model, and can publish a PII-free report with a dynamic social preview.

The LLM is used for **one** job: prose → structured workload lines. It never computes prices, ranks models, or writes savings figures.

## System diagram

```mermaid
flowchart LR
  U[Visitor] -->|cold visit| H[Next.js landing page]
  H --> A[Analyzer UI<br/>React + Zustand persist]
  A -->|description, ≤2,000 chars| I[POST /api/intake]
  I --> RL[Per-IP rate limits]
  RL --> SS[(Shared state<br/>Postgres or Upstash)]
  I --> BR[Atomic budget reserve]
  BR --> SS
  BR --> LLM[Intake provider<br/>Bedrock Converse Sonnet 5.6<br/>or OpenAI-compatible fallback]
  LLM --> Z[Zod + cross-field checks]
  Z -->|validated lines| A
  Z -->|invalid / timeout / no workload| A
  A -->|Calculate| E[Pure TS cost engine<br/>runs in browser]
  E --> A
  A -->|Create public link| R[POST /api/reports]
  R --> RV[Validate workload]
  RV --> RE[Recompute engine<br/>server-side]
  RE --> DB[(Postgres via DATABASE_URL<br/>or Supabase REST)]
  A -->|email / call / price-drop| L[POST /api/leads]
  L --> DB
  L -->|lead stored first| EM[Resend transactional email]
  DB -->|GET /r/slug| P[Public report<br/>force-dynamic]
  P --> OG[next/og 1200×630 PNG<br/>OG + Twitter card]
```

## Data flow

1. **Landing page.** Static marketing page, hero, five-lever explainer, FAQ and CTA to `/analyze`. No login and no tracking scripts.
2. **Draft input.** The analyzer is a client component. Zustand's `persist` middleware stores the description, editable lines, last result and report slug in `localStorage`, rehydrated after mount (`skipHydration`) so server-rendered HTML does not mismatch the client. On hydration, `mergePersistedState` validates the saved draft against the current catalog and schemas: stale model ids, invalid enums/numbers and malformed metadata are repaired or dropped, results from another engine version or referencing missing models are discarded, and the draft is marked stale if a repair changed it. Reloading restores a safe draft instead of crashing the editor.
3. **Plain-English intake.** Pressing **Extract workload** sends only the capped textarea to `POST /api/intake`. The route applies an 8 KB body cap, Zod length validation, salted-hash per-IP limits, and an atomic worst-case budget reservation before calling the LLM. The response is parsed, schema-validated, and returned. The client marks every field named in `inferredFields`, shows the assumptions, and lets the user edit before any math runs. Failures leave the manual form fully usable.
4. **Deterministic calculation.** **Calculate my savings** runs `analyzeWorkload` in the browser from the shared pure-TS engine (`src/lib/engine/`). It validates the workload first, then applies levers in fixed order: downgrade → caching → batch → routing → committed capacity. The result is persisted in the browser. There is no LLM in this path and no network call.
5. **Public report creation.** **Create public link** sends only `{ workload: { lines } }` to `POST /api/reports`. The server ignores any client-supplied results or PII, re-validates the workload, recomputes the result with the same engine, generates a 10-character `nanoid` slug, and stores a PII-free snapshot in Postgres (direct `DATABASE_URL` or Supabase REST). The browser gets `/r/{slug}`.
6. **Lead capture.** The email form sends email, optional company/role/spend band, intent (`report`, `meterline-call`, or `price-drop`), optional report slug, and a hidden honeypot field. The route validates, drops honeypot submissions with a fake success, rate-limits by salted IP hash, verifies the report exists, **stores the lead before attempting email**, then calls Resend. A Resend outage loses the email, not the lead; the response reports `emailSent`.
7. **Public report read.** `/r/[slug]` is `force-dynamic`, validates the slug against `^[A-Za-z0-9_-]{10,24}$`, loads the stored snapshot, and renders the same `ResultsView` component used by the analyzer. The page contains workload, models, volumes, prices and results only — never email, company or role.
8. **Social preview.** `opengraph-image.tsx` and `twitter-image.tsx` call the same `buildReportOgImage` renderer, which produces a 1200×630 PNG with the savings figure and aggregate totals. Missing or invalid reports get a branded fallback card rather than an error page. Metadata declares `summary_large_image` and canonical URL.
9. **Audit.** Every intake attempt (including budget-denied, timeout, invalid-output and provider-error cases) is written to `llm_calls` with model, input size, estimated/actual cost, token usage and latency. Leads and reports live in separate tables.

## Why this stack

- **Next.js 16 App Router + React 19 + TypeScript strict.** One deployable codebase covers the static landing page, the client analyzer, server route handlers with secrets, dynamic public reports, metadata, and `next/og`. TypeScript is end-to-end: the same `Workload`/`ReportResult` types and Zod schemas are used by the engine, route handlers, tests and UI.
- **Tailwind CSS 4, hand-built components.** No site builder and no dashboard template. A small design system (`button`, `form`, `logo`, tokens in `globals.css`) keeps the marketing page and report visually consistent. Lucide supplies icons.
- **Zustand with `persist`.** The form is the product's main input surface; losing it on reload is a real conversion killer. `persist` is smaller than a server-side draft model and keeps the “nothing leaves the page until you ask” promise. `skipHydration` avoids SSR hydration mismatches.
- **Pure TypeScript cost engine.** Deterministic, unit-testable, shared by browser and server. No floating service to keep in sync, no LLM in the math, and the server can recompute exactly what the user saw before persisting a public report.
- **Zod at every boundary.** Request bodies, URL slugs, LLM output, stored rows and report shape. The LLM's JSON Schema enforces shape at sampling time; Zod enforces ranges, enums, provider/model consistency and output limits after the call.
- **Postgres (Supabase).** Relational fit for reports, leads, an audit log and shared counters; row-level security with no anon policies. The server prefers a direct `DATABASE_URL` (the Supabase transaction pooler over IPv4 works from Lambda) and also supports the Supabase REST service-role key as an alternative. The migration is checked in and idempotent.
- **AWS Bedrock Converse via SDK v3, behind a provider interface.** The Bedrock provider calls Claude Sonnet 5.6 on the `global.anthropic.claude-sonnet-5-6` inference profile through `@aws-sdk/client-bedrock-runtime`'s `ConverseCommand` with `outputConfig.textFormat` JSON-schema structured output. On Lambda, the execution role's narrowly scoped `bedrock:InvokeModel` permission supplies credentials — there is no long-lived model API key in the function environment. The client is cached per region/endpoint, capped at one attempt, and aborted at 20 seconds. An OpenAI-compatible Chat Completions implementation stays behind the same `callIntakeModel` interface for production gateways and credential-free tests. The live Lambda uses that path (`INTAKE_PROVIDER=openai`) against **IsoQuant** (`https://api.isoquant.ai/v1`, model `deepseek-v4.1-flash`, the latest alias serving revision 1214) because the AWS account's Sonnet 5.6 model agreement failed with `INVALID_PAYMENT_INSTRUMENT` (checked 2026-12-23); the Bedrock path is wired and tested but cannot be invoked until the AWS account has a valid payment instrument.
- **Shared state: Postgres or Upstash Redis REST.** Per-IP rate limits and the atomic daily budget live in `shared_counters` with `INSERT ... ON CONFLICT` when `DATABASE_URL` is set, or in Upstash via Lua `EVAL` when Upstash is configured. A pure in-memory backend makes local dev/tests work without credentials.
- **Resend HTTP API.** A single `fetch`, no SDK lock-in, and a clear transactional-email failure mode. Leads are stored before the send.
- **Vitest + GitHub Actions.** Fast unit/route tests with no browser dependency; CI runs lint, typecheck, tests and a production build on every push to `main`.

## Keeping LLM cost and latency bounded

The AI endpoint is the only variable-cost, variable-latency part of the system. It is bounded in layers, all server-side:

| Layer | Bound | What happens at the limit |
| --- | --- | --- |
| Request body | 8 KB; description ≤2,000 chars | 400/413 `invalid_request`; UI explains the cap. |
| Output | Converse `inferenceConfig.maxTokens: 2500` (fallback `max_completion_tokens: 2500`); strict JSON schema | Provider stops; incomplete JSON fails Zod → 422 `invalid_ai_output`, manual form stays available. |
| Time | 20 s `AbortSignal.timeout`; SDK `maxAttempts: 1`; no retries | 504 `ai_timeout`; reservation released; UI falls back. |
| Per-IP burst | 6 intake calls / 10 min | 429 `rate_limited` + `Retry-After`. |
| Per-IP daily | 30 intake calls / 24 h | Same, until the fixed window expires. |
| Shared daily spend | **Hard $5/day** (UTC), code ceiling cannot be raised by env | 429 `budget_exhausted` + `Retry-After` until UTC midnight; the manual form still works. |
| Shared state | Production requires Postgres (`DATABASE_URL`) or Upstash for intake | Missing both → 503 `ai_unavailable` (fail closed), never per-instance budget accounting. |

**Budget mechanics.** Before the call, `estimateWorstCaseUsd` reserves `ceil((systemPromptChars + descriptionChars)/3) + 120` input tokens plus the full 2,500 output tokens at known prices (Bedrock `global.anthropic.claude-sonnet-5-6` uses the AWS offer rates $2/$10 per 1M tokens, with +10% for regional profiles such as `in.*`; Bedrock inference-profile and foundation-model ARNs unwrap to those same rates; IsoQuant's `deepseek-v4.1-flash` aliases use its published $0.06/$0.39 per 1M rates; OpenRouter's slash-prefixed `deepseek/deepseek-v4.1-flash` ids use conservative DeepSeek list rates; an unknown configured model reserves at the highest published input/output rate across the catalog and known intake providers — currently $8/$40 per 1M tokens — instead of a small flat guess). `reserveBudget` is a single atomic operation — a Lua script (`GET` → compare → `INCRBYFLOAT` → `EXPIRE`) on Upstash, or `INSERT ... ON CONFLICT DO UPDATE ... WHERE` on Postgres — so concurrent Lambda instances cannot both slip under the cap. After a successful call, the route reconciles the reservation to provider-reported usage when both token counts are present. If usage is missing or the model is unknown, it deliberately keeps the full worst-case reservation; if the provider call fails before completion, it releases the reservation to zero. The budget key is `llm:budget:YYYY-MM-DD` (UTC) with a two-day TTL. The environment can lower the cap, but `HARD_DAILY_BUDGET_USD = 5` and `Math.min(env, 5)` prevent raising it. Even with a cheap default model, per-IP limits and the global budget mean a single visitor cannot run up a bill; the cap is a spend ceiling, not a target.

**Latency.** One non-streaming model call (Bedrock Converse or the OpenAI-compatible fallback), 2,500 output-token cap, 20-second timeout, no retry loop (Bedrock SDK `maxAttempts: 1`). The report calculation and public read do not call an LLM at all. The only other network hops are Postgres/Redis (rate limit + reserve), Postgres (report/lead write), Resend (lead email, after storage) and `next/og` (CPU image render). If the provider is slow or down, the user loses the convenience of prose extraction, not the product: the manual form has every field and the engine is entirely local.

**Rate limits.** Keys are `ratelimit:{bucket}:{limit}:{windowSeconds}:{saltedIpHash}`. Burst and daily rules use separate keys so a shorter TTL cannot erase the longer window. Intake: 6/10 min + 30/day. Reports: 20/10 min + 100/day. Leads: 5/10 min + 20/day. Production reports/leads fail closed if rate limiting or storage is unavailable rather than silently degrading. Limits are fixed-window counters, a deliberate simplicity/accuracy trade-off documented in `README.md`.

## Privacy and security model

- **No secrets in the client.** `OPENAI_API_KEY` (OpenAI-compatible fallback only), `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `UPSTASH_REDIS_REST_TOKEN`, `RESEND_API_KEY` and `IP_HASH_SALT` are server-only; `.env*` is gitignored except `.env.example`. LLM calls happen only in route handlers. Bedrock credentials come from the Lambda execution role or the local AWS credential chain and are never exposed to the browser.
- **PII separation.** Public `reports` rows contain workload + results only. `leads` is a separate table with RLS enabled and no anon/authenticated policies; only the server-side database connection/service role can read or write. Public pages never query leads.
- **IP handling.** Raw IPs are never stored. `hashIp` uses SHA-256 over `salt:ip` and keeps 24 hex chars. The hash is used for rate limits and optionally on lead rows for abuse review.
- **Prompt injection.** The system prompt marks user text as data, the only tools are none, output is a closed schema, and the user must review fields. Worst case is a weird but schema-valid workload the user can edit; no secrets or privileged actions are reachable.
- **Public-link enumeration.** 10-char nanoid slugs plus per-IP creation limits. Reports are public by design; users are told not to submit secrets, and the intake copy repeats that warning.
- **Spam.** Honeypot field (`website`) returns a fake success without storing or emailing; per-IP lead limits; optional Turnstile/WAF is the next step if spam appears.
- **Row validation.** Stored JSON is re-validated on read (`workloadSchema`, `isReportResult`); malformed rows render not-found instead of crashing. Slug format is checked before any DB lookup. Browser-persisted drafts get the same treatment against the current catalog before they reach React.

## What I'd change for 10,000 reports/day

At 10k reports/day the average is ~0.12 writes/s; even a 10× launch spike is ~1.2/s. The current synchronous design would survive that, but the following are the real scaling changes:

1. **Cache the public read path at the edge.** Reports are immutable snapshots. Add `Cache-Control: public, s-maxage=31536000, stale-while-revalidate=86400` (or Next's `revalidate`) keyed by slug, and put a CDN in front. Reads stop hitting Postgres after the first request. Keep creation and metadata uncached.
2. **Pre-render OG images at creation.** `next/og` is the most CPU-expensive request and social crawlers hit it independently. Generate the PNG once in a background job, store it in object storage (Supabase Storage/S3/Vercel Blob), and serve immutable CDN URLs. Fall back to on-demand `next/og` only for misses.
3. **Move lead email off the request path.** Store the lead, enqueue the Resend send (QStash/Inngest/SQS) with retries and a dead-letter queue. Return immediately; alert on failures. This keeps `POST /api/leads` latency independent of the email provider.
4. **Database hygiene.** Keep the primary-key slug lookup; add monthly partitions or archive reports older than 90 days to object storage (the share URL can stay valid via a cold-read path). Compress JSONB if needed. At ~5–8 KB per report, 10k/day is roughly 50–80 MB/day uncompressed — manageable, but retention should be a decision, not an accident. Use Supabase's pooler, statement timeouts, and a read replica if public reads are not fully cached.
5. **Queue intake and make the budget global.** Postgres or Upstash already gives a global counter; at much higher volume, batch reconciliation and alert at 50/80/100% of the daily cap. Add a global concurrency cap so a botnet cannot exhaust the $5 in one minute before legitimate users arrive. (The per-IP limits and worst-case reservation already make overspend impossible; this is fairness/latency, not safety.)
6. **Observability and abuse.** Structured logs with request IDs, metrics for intake success/422/timeout rates, budget remaining, report/lead 429s, DB latency and OG render time. Alert on error-rate and budget burn. Add Turnstile or a WAF rule for lead spam if it appears.
7. **Price-change re-runs.** Reports store `catalogCheckedAt` and engine version. At scale, a price-change job can recompute reports with the new catalog, mark old snapshots stale, and email only users who opted into price-drop alerts — never silently mutate a shared URL. This is the bonus feature I would build next.
8. **Keep the engine local.** It is pure CPU, microseconds per line, and shared by client/server. There is no reason to turn it into a service at 10k/day; the bottlenecks are image rendering, email I/O and database reads.

*Architecture reflects the code on `main`; see `README.md` for setup and `TESTS.md` for the test map.*
