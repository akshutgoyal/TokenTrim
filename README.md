# TokenTrim

TokenTrim is a free, no-login LLM cost analyzer: describe your AI workload in plain English (or enter it manually) and get a sourced, line-by-line plan to cut your bill. It pairs a small LLM intake layer that only reads plain English with a deterministic cost engine that applies five levers in order — model downgrade, prompt caching, batch pricing, smart routing, and Meterline committed capacity — across 22 models from six providers. The app is built with Next.js 16, persists reports/leads and shared rate-limit/budget counters in Postgres (Supabase), sends lead emails by Resend, enforces a hard $5/day LLM budget atomically, and fails closed in production when dependencies are absent.

**Deployed URL:** <https://v5pw54av6mp3wrlxbxw4digxxe0qmztv.lambda-url.ap-south-1.on.aws/> (`/analyze` for the analyzer)

> **Deployment status — live, core flow configured.** The URL above is a real AWS Lambda deployment (container image + Lambda Web Adapter + Function URL). Landing, the manual workload editor, **Load example numbers**, the deterministic cost engine, lever chart, per-line breakdown, plain-English intake, PII-free public reports (`/r/[slug]` + OG/Twitter images), lead capture, and client-side draft persistence all run there. Saved drafts are validated and repaired against the current catalog on hydration, so a stale or corrupt `localStorage` entry cannot crash the analyzer. Reports, leads, LLM audit rows, per-IP rate limits and the atomic daily budget are stored in Supabase Postgres through its IPv4 transaction pooler (`DATABASE_URL`).
>
> Plain-English intake has a complete **AWS Bedrock Claude Sonnet 5.6** provider (`INTAKE_PROVIDER=bedrock`, `global.anthropic.claude-sonnet-5-6`, `ap-south-1`) using the Converse API with JSON-schema structured output and the same $5/day ceiling. The Lambda execution role already carries least-privilege `bedrock:InvokeModel` permission for that inference profile and foundation model, and the path is covered by mocked-SDK tests — **but it is not live yet**: on 2026-12-23 AWS reported the Sonnet 5.6 model agreement as `ERROR: INVALID_PAYMENT_INSTRUMENT` (the account has no valid payment instrument and is unverified), so Converse invocations return `AccessDeniedException`. The live Lambda therefore uses the OpenAI-compatible path (`INTAKE_PROVIDER=openai`) against **IsoQuant** (`https://api.isoquant.ai/v1`, model `deepseek-v4.1-flash`, the latest alias currently serving revision 1214) with a server-side key; switching to Bedrock is a config-only change once AWS accepts a payment instrument. The OpenAI-compatible path also serves local development and credential-free tests. Resend is not configured on this Lambda yet, so a lead submission is stored and the API returns `emailSent: false` until a verified sender/API key is added; the email path is implemented and covered by tests. The automated tests, local development and the mock-LLM captures below remain credential-free.

**Lighthouse mobile on the deployed URL** (Lighthouse 13.9.1, two runs each; full results and reproduction steps in [`docs/LIGHTHOUSE.md`](docs/LIGHTHOUSE.md)):

| Page | Performance | Accessibility | Best Practices | SEO |
| --- | ---: | ---: | ---: | ---: |
| `/` | 90–96 | 100 | 100 | 100 |
| `/analyze` | 89 | 100 | 100 | 100 |

Targets were ≥ 85 performance, ≥ 90 accessibility, and ≥ 90 best practices.

## Screenshots

| Landing page — live deployment | Results — live deployment |
| --- | --- |
| ![TokenTrim landing page](docs/screenshots/01-landing.png) | ![Results headline, comparison and savings](docs/screenshots/03-results.png) |
| **Five-lever breakdown — live deployment** | **Public report — local mock run** |
| ![Lever-by-lever savings waterfall](docs/screenshots/04-levers.png) | ![PII-free public report](docs/screenshots/06-report.png) |

The landing, results, and lever images were captured from the live Lambda URL after loading the example workload into the manual form. The report, extracted-lines, Meterline confirmation, OG card, and mobile screenshots were captured from a local production build with a mock LLM and in-memory storage; the local `localhost` share link and "email isn't configured" notice visible in some of them are accurate to that local mock run.

More captures: [plain-English extraction](docs/screenshots/02-analyze-extracted.png) · [Meterline booked state](docs/screenshots/05-meterline-success.png) · [dynamic OG card](docs/screenshots/07-og-card.png) · [mobile report](docs/screenshots/08-mobile-report.png)

## Demo video

[Watch the 65-second walkthrough (`docs/demo.mp4`, 4.1 MB, 1280×800 H.264)](docs/demo.mp4)

It follows the complete flow: landing → example description → AI extracts two workload lines → calculate ($1,360/mo saved from $1,374) → five levers → Meterline CTA → lead form → PII-free public report → OG card → reload persistence. The recording uses a local production build with a mock OpenAI-compatible server (no real API key was available), so the intake line and delivery notice reflect that mock environment.

## Quick start

Requires Node.js 22+ and pnpm 12 (`corepack enable` if needed).

```bash
pnpm install
cp .env.example .env.local   # optional for the manual analyzer
pnpm dev                     # http://localhost:3000
```

No keys are needed to try the deterministic engine: open `/analyze`, click **Load example numbers**, then **Calculate my savings**. Plain-English intake and share/lead flows need the relevant keys below. In development and tests, missing Postgres/Redis fall back to in-process substitutes; production never does.

```bash
pnpm test        # 115 tests in 16 Vitest files, no network or credentials
pnpm lint
pnpm typecheck
pnpm build
pnpm start       # serve the production build
```

## Environment variables

| Variable | Needed for | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Public URLs, canonical tags, OG images, report links | Set to the public origin; static metadata and OG routes bake it in at build time. |
| `INTAKE_PROVIDER` | Plain-English intake | `bedrock` for AWS Bedrock Converse (Claude Sonnet 5.6) or `openai` (default) for any OpenAI-compatible endpoint. Without a configured provider, intake returns a clear fallback to the manual form. The current live Lambda sets `openai` while the AWS billing block remains; the Bedrock path is ready for `bedrock`. |
| `BEDROCK_MODEL_ID` | Bedrock intake | Model or inference-profile ID; defaults to `global.anthropic.claude-sonnet-5-6`. The Lambda role needs `bedrock:InvokeModel` on the profile and its foundation model. |
| `BEDROCK_REGION` | Bedrock intake | AWS region for Converse; defaults to `AWS_REGION`, then `AWS_DEFAULT_REGION`, then `ap-south-1`. |
| `BEDROCK_ENDPOINT_URL` | Bedrock intake | Optional endpoint override (VPC endpoint or local mock); leave unset in production. Credentials use the standard AWS chain. |
| `OPENAI_API_KEY` | OpenAI-compatible intake | Bearer key for the configured endpoint (the live Lambda uses an IsoQuant key). Only used when `INTAKE_PROVIDER=openai`. Without it, intake returns a clear fallback to the manual form. |
| `OPENAI_BASE_URL` | OpenAI-compatible intake | Defaults to the OpenAI API; point at a compatible gateway or local mock. The live Lambda points at `https://api.isoquant.ai/v1`. |
| `INTAKE_MODEL` | OpenAI-compatible intake | Structured-output model name; defaults to `gpt-6-luna`. The live Lambda uses `deepseek-v4.1-flash` (IsoQuant's latest alias, serving revision 1214). Ignored when `INTAKE_PROVIDER=bedrock`. |
| `LLM_ENABLED` | Plain-English intake | Set `false` to switch intake off without removing keys. |
| `LLM_DAILY_BUDGET_USD` | Daily LLM cap | Defaults to 5; the app refuses values above the hard $5/day ceiling. |
| `DATABASE_URL` | Postgres storage + shared rate-limit/budget counters | **Required in production** unless using Supabase REST *and* Upstash. Prefer the IPv4 transaction-pooler URL (port 6543) on serverless hosts like Lambda. Run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) first. `SUPABASE_DB_URL` is also accepted. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Optional shared-state backend (rate limits + atomic daily LLM budget) | When set, takes precedence over Postgres counters. `KV_REST_API_URL` / `KV_REST_API_TOKEN` are also accepted. |
| `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`), `SUPABASE_SERVICE_ROLE_KEY` | Reports + leads via Supabase REST | Alternative to `DATABASE_URL` for storage; still needs a shared-state backend (`DATABASE_URL` or Upstash) in production. Service-role key is server-only. |
| `RESEND_API_KEY`, `EMAIL_FROM`, `LEAD_NOTIFY_EMAIL` | Transactional email | Optional: the lead is stored before email is attempted. `EMAIL_FROM` must be a verified Resend sender; without a key the API returns `emailSent: false`. |
| `IP_HASH_SALT` | Privacy | Salt for hashing client IPs used in rate-limit keys and lead records; use a long random value in production. |

### Full production checklist

1. Create a Supabase Postgres project and run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) in its SQL editor. It is idempotent and creates `reports`, `leads`, `llm_calls` and `shared_counters`, all with RLS enabled and no anon policies.
2. Set `DATABASE_URL` to the project's transaction-pooler URL (IPv4, port 6543) — it backs storage, per-IP limits and the atomic worst-case-then-reconcile $5/day LLM budget. Alternatively use Supabase REST (`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`) for storage and Upstash Redis REST for shared state.
3. Verify a sending domain in Resend, set `RESEND_API_KEY` / `EMAIL_FROM`, and choose the internal `LEAD_NOTIFY_EMAIL` if you want BCC notifications.
4. Choose the intake provider: `INTAKE_PROVIDER=openai` with an OpenAI-compatible key, base URL and intake model (the live Lambda uses IsoQuant: `https://api.isoquant.ai/v1` + `deepseek-v4.1-flash`), or `INTAKE_PROVIDER=bedrock` (model defaults to `global.anthropic.claude-sonnet-5-6`; grant the host role `bedrock:InvokeModel` on the inference profile and its foundation model).
5. Set the variables on your host (for the current deployment, on the Lambda function), generate a random `IP_HASH_SALT`, and set `NEXT_PUBLIC_SITE_URL` before building.

## Deploy

### AWS Lambda container (current deployment)

The image built by [`Dockerfile`](Dockerfile) runs the Next.js standalone server behind the AWS Lambda Web Adapter, exposed through a public Lambda Function URL. One-time setup creates the ECR repository, an execution role with CloudWatch Logs + ECR pull permissions plus `bedrock:InvokeModel` for the Claude Sonnet 5.6 inference profile and foundation model, and a 512 MB / 30 s x86_64 Lambda function with a Function URL (`AuthType NONE`) and public invoke permissions. After that, deploy with:

```bash
NEXT_PUBLIC_SITE_URL="https://<your-function-url>" ./scripts/deploy-aws.sh
```

The script builds `output: "standalone"`, builds and pushes the image, updates the function code, and refreshes `NEXT_PUBLIC_SITE_URL` while preserving any secrets already set on the Lambda function.

### Any Node or container host

```bash
pnpm install --frozen-lockfile
NEXT_PUBLIC_SITE_URL="https://your-domain" pnpm build
pnpm start
```

Or run `pnpm build` followed by `docker build -t tokentrim . && docker run -p 3000:3000 --env-file .env.local tokentrim`. Vercel also works: import the repo, add the environment variables, and run the SQL migration — the repository's GitHub Actions workflow runs lint, typecheck, tests, and a production build on every push to `main`.

## Decisions

1. **The LLM reads; the code does the math.** Plain-English intake is the only AI call. It returns a closed-enum, Zod-validated draft (`PROMPTS.md`), inferred fields are visibly marked for review, and all calculations run in the deterministic engine. If the LLM is missing, over budget, rate-limited, or returns invalid output, the UI falls back to the manual form and example loader instead of guessing.
2. **Levers run in a fixed order on the remaining bill, so nothing is double-counted.** Downgrade → prompt caching → batch → routing → Meterline committed capacity, each applied to the residual from the previous step. Routing only shifts 30% of easy requests when the quality bar allows it and targets a small-tier model; the committed-capacity discount is 20% and only touches spend still eligible after the earlier levers. An invariant test checks every model in the catalog for double-counting, and low-savings workloads get an honest "you're already close to optimal" path.
3. **Production fails closed on shared state and hard budgets.** Rate limits and the $5/day cap need a shared atomic store, so production requires Postgres (`DATABASE_URL`, atomic `INSERT ... ON CONFLICT` counters in `shared_counters`) or Upstash Redis (Lua `EVAL`); reports and leads require Postgres — direct `DATABASE_URL` preferred, with Supabase REST + service-role key supported as an alternative. The budget reserves worst-case cost atomically before the model call, reconciles actual usage after, and keeps the full reservation if usage is missing — a missing `usage` field can never reset spend to zero. An intake model outside the price table reserves at the highest published input/output rate across the catalog instead of a small flat guess, so an expensive custom model cannot under-reserve the cap. Local in-memory substitutes exist only outside production.
4. **One Next.js codebase, deployed as a standalone Lambda container.** App Router colocated the landing page, analyzer, API routes, report pages, and `next/og` images, avoiding a separate SPA/API split. The container image plus Lambda Web Adapter gives a public HTTPS origin with no vendor account; cold starts cost about 2.8 s and warm requests about 0.3 s, which is acceptable for a low-traffic share-tool while keeping the deploy reproducible from the CLI.
5. **Pricing and tier placements are sourced, versioned data.** All 22 models across six providers carry official price links checked on 2026-12-20 (`PRICING_SOURCES.md`), and tier placement is backed by public benchmark evidence with explicit corrections (`MODEL_TIERS.md`) rather than marketing labels. The trade-off is a dated snapshot: prices change and users should re-check before acting on large savings, which the UI and docs disclose.

## Documentation

- [`ARCHITECTURE.md`](ARCHITECTURE.md) — diagrams, data flow, stack rationale, cost/latency bounds, 10k reports/day changes
- [`BUILD_LOG.md`](BUILD_LOG.md) — daily log across the six-day window
- [`RETRO.md`](RETRO.md) — hardest bug, reversed decision, prompt evolution, AI tools, self-ratings
- [`TESTS.md`](TESTS.md) — every test file, coverage summary, and commands
- [`PROMPTS.md`](PROMPTS.md) — verbatim intake prompt, JSON schema, and failed prompt iterations
- [`MODEL_TIERS.md`](MODEL_TIERS.md) and [`PRICING_SOURCES.md`](PRICING_SOURCES.md) — tier evidence and dated price sources
- [`LANDING_COPY.md`](LANDING_COPY.md), [`GTM.md`](GTM.md), [`UNIT_ECONOMICS.md`](UNIT_ECONOMICS.md), [`METRICS.md`](METRICS.md) — copy, go-to-market, unit economics, and metrics
- [`CUSTOMER_CONVERSATIONS.md`](CUSTOMER_CONVERSATIONS.md) — template for the three required real interviews; **not yet filled** (no interviews have happened yet and none will be invented)
- [`docs/LIGHTHOUSE.md`](docs/LIGHTHOUSE.md) — deployed mobile Lighthouse results and fixes
