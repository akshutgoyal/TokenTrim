# Tests

TokenTrim has **115 automated tests across 16 Vitest files**, all runnable with no network, database or API keys. The suite uses an in-process shared-state stand-in and in-process report/lead storage outside production; route tests stub `fetch`, the AWS Bedrock client, environment variables and Resend.

## How to run

```bash
pnpm install
pnpm test                       # run all 115 tests once
pnpm test:watch                 # watch mode while developing
pnpm vitest run src/lib/engine/analyze.test.ts   # one file
pnpm lint && pnpm typecheck && pnpm build         # what CI runs around the tests
```

CI is defined in `.github/workflows/ci.yml` and runs **lint → typecheck → test → production build** on every push and pull request to `main`. The latest `main` commit is expected to show green checks.

Requirements covered by this suite:

- **Cost engine (≥5 tests):** 18 tests in `src/lib/engine/` — `cost.test.ts` (9) and `analyze.test.ts` (9), including the catalog-wide no-double-counting invariant.
- **LLM output validation (≥2 tests):** 18 dedicated tests across `src/lib/schema/intake.test.ts` (6) and `src/lib/intake/parse.test.ts` (12), plus route tests in `src/app/api/intake/route.test.ts` that exercise non-JSON, schema-invalid and empty-line model responses end to end, and provider-contract tests for both the OpenAI-compatible fallback and AWS Bedrock Converse.
- **Abuse protection and failure modes:** per-IP rate limits, honeypot, input caps, atomic daily budget, refunds/reconciliation, Bedrock access-denied/timeout handling, and production fail-closed checks for storage, shared state (Postgres/Redis), and the LLM budget.
- **Client-state reliability:** 7 tests in `src/lib/store/workload-store.test.ts` cover persisted localStorage draft validation, repair/drop of stale or corrupt lines and metadata, stale-result invalidation, and result schema/catalog checks on hydration.

## Test map

| File | Tests | Area |
| --- | ---: | --- |
| `src/lib/engine/analyze.test.ts` | 9 | Cost engine, lever order, no double-counting |
| `src/lib/engine/cost.test.ts` | 9 | Token-cost primitives and provider rates |
| `src/lib/schema/workload.test.ts` | 2 | Workload request schema |
| `src/lib/schema/intake.test.ts` | 6 | LLM output schema |
| `src/lib/intake/parse.test.ts` | 12 | LLM parsing, prompt/schema contract, budget math |
| `src/lib/intake/bedrock.test.ts` | 6 | AWS Bedrock Converse request, usage and error mapping |
| `src/lib/store/workload-store.test.ts` | 7 | Persisted draft sanitization and store merge |
| `src/lib/server/rate-limit.test.ts` | 13 | Rate limits, IP hashing, budget guard, storage/Postgres config |
| `src/lib/server/email.test.ts` | 6 | Email builder and Resend adapter |
| `src/lib/og/data.test.ts` | 1 | PII-free OG data |
| `src/lib/format.test.ts` | 3 | Formatting helpers |
| `src/app/api/reports/route.test.ts` | 7 | Report creation API |
| `src/app/api/intake/route.test.ts` | 17 | AI intake API, OpenAI-compatible provider contract and abuse/cost guards |
| `src/app/api/intake/route.bedrock.test.ts` | 6 | AI intake API with Bedrock Claude Sonnet 5.6 (mocked SDK) |
| `src/app/api/leads/route.test.ts` | 9 | Lead capture API |
| `src/lib/examples.test.ts` | 2 | Manual example workload validity |
| **Total** | **115** | |

## Every automated test

### `src/lib/engine/analyze.test.ts` — 9 tests

Core cost engine. Ranking and eligibility, all five levers in order, routing, honest zero-saving and upgrade cases, and a property-style sweep over every catalog model × task × quality bar × share combination proving the levers add up to the total saving (no double-counting).

- only ranks models that meet the quality requirement for the task
- picks the cheapest frontier model for a must-stay-frontier chat line
- offers the three cheapest eligible options with deterministic order
- applies caching to the recommended model, not the replaced model
- routes 30% of easy chat requests to the cheapest small model
- reports an already-efficient line honestly and keeps only capacity savings
- flags a quality mismatch and keeps the ledger honest when an upgrade is needed
- never double-counts across the whole catalog and every task/lever combination
- sums line results into totals, annual savings and lever totals

### `src/lib/engine/cost.test.ts` — 9 tests

Token-cost primitives. Standard cost, cache-read pricing, batch-on-top-of-cache, provider-specific real rates (Anthropic, Gemini, DeepSeek no-batch, no-cache models) and input clamping.

- computes standard monthly cost from published per-token prices
- bills the repeated prefix at the cache-read price
- applies batch pricing only to the batch-eligible share, on top of caching
- prices a fully batched, fully cached line at batch cached rates
- combines Anthropic cache and batch rates exactly
- prices Gemini 4 Carbon batch + implicit cache rates
- treats batch as a no-op when the provider has no batch discount
- treats caching as a no-op when the model has no cache pricing
- clamps out-of-range shares and ignores non-positive token counts

### `src/lib/schema/workload.test.ts` — 2 tests

Request-boundary schema for workload lines: valid payloads, provider/model mismatch, numeric ranges, and workload size limits.

- accepts a valid workload and rejects provider/model mismatches
- rejects invalid numeric ranges and empty or oversized workloads

### `src/lib/schema/intake.test.ts` — 6 tests

Zod contract for LLM output: enum checks, provider/model consistency, inference flags, assumptions, share ranges, empty-line handling and description length.

- accepts a well-formed LLM payload and defaults optional lists
- keeps labels, inferred flags and assumptions when valid
- rejects hallucinated model ids and provider/model mismatches
- rejects missing fields, out-of-range shares, bad counts and empty output
- accepts an empty lines array so the route can report 'no workload found'
- validates the intake request description length

### `src/lib/intake/parse.test.ts` — 12 tests

LLM output parsing and the strict structured-output contract: fenced JSON, normalization, malformed/out-of-range output, line cap, JSON Schema strict-mode invariants, prompt catalog coverage, and worst-case/actual intake cost math for catalog, gateway, unknown and Bedrock Sonnet 5.6 models (including ARN forms).

- parses fenced JSON and normalizes labels, summary and assumptions
- omits empty label and summary strings instead of keeping blank text
- rejects non-JSON, malformed and empty completions
- rejects out-of-range, wrong-type and unbounded values from the model
- caps the number of extracted lines
- is valid for OpenAI strict mode: all properties required, no numeric bounds
- system prompt lists every catalog model and provider, and caps user input
- estimates worst-case cost from catalog pricing and the output cap
- reserves the highest published rate for unknown models so they cannot under-reserve
- prices known gateway intake models (OpenRouter DeepSeek and IsoQuant DeepSeek V4.1 Flash) so budget reconciliation stays accurate
- prices Bedrock Claude Sonnet 5.6 intake models, including the regional premium and inference-profile/foundation-model ARNs
- reconciles against provider-reported token usage

### `src/lib/intake/bedrock.test.ts` — 6 tests

AWS Bedrock Converse provider contract with a fake SDK client: fixed prompt and JSON-schema `outputConfig`, user-message cap, usage mapping, empty responses, HTTP-status preservation, and timeout/network error mapping.

- sends the fixed prompt, strict JSON schema and capped output via Converse, then maps usage
- caps the user message and accepts extra non-text content blocks
- maps provider-reported missing usage to null tokens so the route keeps the worst-case reserve
- throws an empty-response ai_error when the model returns no text
- preserves the AWS HTTP status in ai_error without leaking provider details
- maps network errors to ai_error and aborts/timeouts to ai_timeout

### `src/lib/server/rate-limit.test.ts` — 13 tests

Server guards: fixed-window per-IP limits, stacked rules, salted IP hashing/header parsing, production shared-state fail-closed switch, Postgres shared-state/storage selection, UTC budget keys, atomic reservation/reconciliation, row validation and the production storage fail-closed switch.

- allows requests up to the limit and then blocks with a retry hint
- enforces stacked rules in order and stops on the first failure
- hashes IPs with a salt and never returns the raw address
- takes the first forwarded hop and falls back to x-real-ip
- fails closed in production without shared state instead of using per-instance memory
- uses Postgres for shared state and storage when DATABASE_URL is configured
- rounds USD to six decimal places and keys by UTC day
- reserves atomically, denies over-budget calls, and reconciles to actual cost
- keeps the full reservation when no usage is reported
- accepts a well-formed results object and rejects corrupt ones
- maps valid rows and drops rows with invalid workloads or results
- uses in-memory storage outside production and fails loudly in production without a database
- normalises Postgres Date columns in report rows

### `src/lib/server/email.test.ts` — 6 tests

Transactional email builder and Resend adapter: HTML escaping, intent-specific subjects, XSS-safe links, missing key, success and network failure handling.

- escapes HTML special characters
- builds intent-specific subjects, report link, summary table and plain text
- escapes a hostile site URL in links
- returns a structured failure when the API key is missing
- posts the message to Resend and reports the provider id
- never throws on HTTP errors or network failures

### `src/lib/og/data.test.ts` — 1 tests

Public OG data extraction: only aggregate, PII-free figures are passed to the image renderer.

- extracts only aggregate figures suitable for a public preview card

### `src/lib/format.test.ts` — 3 tests

Presentation helpers for USD, per-request prices, percentages and compact counts.

- formats money with cents under $1,000 and whole dollars above
- keeps cents for small headline figures and rounds larger ones
- formats per-request prices, percentages and compact counts

### `src/app/api/reports/route.test.ts` — 7 tests

`POST /api/reports` route: server-side recomputation, PII-free storage, slug format, validation, body limits, rate limits, missing storage, production shared-state fail-closed, and safe report lookup.

- recomputes the workload server-side, stores a PII-free snapshot and returns a slug
- rejects invalid workloads before storing anything
- rejects wrong content types, malformed JSON and oversized bodies
- rate limits report creation at 20 per 10 minutes per IP
- fails with 503 storage_unavailable in production when Supabase is not configured
- fails closed in production without shared Redis even when Supabase REST is configured
- loadStoredReport rejects malformed slugs and missing reports without throwing

### `src/app/api/intake/route.test.ts` — 17 tests

`POST /api/intake` route end to end with a mocked OpenAI-compatible provider: strict structured-output request, validated response, 422 fallbacks, input validation, disabled/fail-closed modes, per-IP limits, daily budget cap, refunds on provider failure, and conservative handling of missing usage.

- returns validated lines, calls the provider with strict structured output, and reconciles the budget
- sends only the description as the user message, never other form data
- returns 422 invalid_ai_output when the model returns non-JSON, and still reconciles actual cost
- returns 422 invalid_ai_output when schema validation fails (hallucinated model or out-of-range values)
- returns 422 no_workload_found when the model extracts zero lines
- rejects malformed JSON, wrong content type, short and oversized descriptions before any model call
- returns 503 ai_unavailable when the model is not configured or disabled
- fails closed in production without shared state so the daily cap cannot degrade
- enforces the per-IP burst limit (6 per 10 minutes) with Retry-After
- enforces the per-IP daily limit (30 per 24 hours) independently of the burst window
- refuses the call when the worst-case reservation would exceed the daily budget
- reserves a frontier-rate ceiling for unknown configured models before calling the provider
- ignores attempts to raise the daily budget above the published $5 hard ceiling
- returns 502 ai_error and refunds the reservation when the provider errors
- returns 504 ai_timeout and refunds the reservation when the provider times out
- treats an empty provider completion as ai_error and refunds
- keeps the full reservation when the provider reports no token usage

### `src/app/api/intake/route.bedrock.test.ts` — 6 tests

`POST /api/intake` route with the AWS Bedrock SDK mocked: Converse contract, model/region defaults, Sonnet 5.6 cost reconciliation, access-denied refunds, timeout handling, and provider toggles/budget guard.

- calls Converse with the strict schema, returns validated lines and reconciles Sonnet 5.6 cost
- defaults to global Sonnet 5.6 and ap-south-1 without requiring an OpenAI key
- accepts an inference-profile ARN in BEDROCK_MODEL_ID and still reconciles at published rates
- returns 502 ai_error, logs the provider failure and refunds the reservation when Bedrock denies access
- returns 504 ai_timeout and refunds the reservation when Bedrock times out
- honours LLM_ENABLED=false and the daily budget guard before calling Bedrock

### `src/lib/store/workload-store.test.ts` — 7 tests

Persisted browser-state hardening: valid drafts round-trip unchanged; stale model ids, invalid enums/numbers and malformed metadata are repaired; duplicate ids and oversized line lists are handled; unsalvageable drafts fall back to one empty line; valid matching results survive rehydration while corrupt, wrong-version or missing-model results are dropped.

- keeps a valid persisted line and its review metadata unchanged
- repairs stale model ids, invalid enums, bad numbers and malformed metadata
- recovers provider from a known model, deduplicates ids and caps line count
- falls back to one empty line when nothing in the draft is salvageable
- restores a valid draft and matching engine result through the store merge option
- drops corrupt results and sanitizes metadata, description and stale markers
- rejects results from another engine version or referencing missing models

### `src/lib/examples.test.ts` — 2 tests

The manual "Load example numbers" workload stays valid against the request schema, produces a large saving, and only references catalog models on the named provider.

- is a valid two-line workload that produces a large saving
- uses catalog models on the provider named in the example

### `src/app/api/leads/route.test.ts` — 9 tests

`POST /api/leads` route with mocked storage/Resend: store-before-email, report link/summary in email, BCC, Resend failures, honeypot, validation, missing report, rate limits, and production fail-closed storage and shared-state checks.

- stores the lead, sends the report email with the savings summary, and returns the report path
- adds the optional notification address as BCC and omits summary when there is no report
- keeps the lead when Resend is not configured, returns an error status, or is unreachable
- swallows honeypot submissions without storing or emailing
- rejects invalid emails, intents, spend bands and overlarge fields
- rejects leads that reference a report slug that does not exist
- rate limits lead submissions at 5 per 10 minutes per IP
- returns 503 storage_unavailable in production without a database and stores nothing
- returns 503 rate_limit_unavailable in production without shared Redis even when Supabase REST is configured
