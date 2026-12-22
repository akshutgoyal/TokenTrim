# TokenTrim

TokenTrim is a free, no-login LLM cost analyzer: describe your AI workload in plain English (or enter it manually) and get a sourced, line-by-line plan to cut your bill. It pairs a small LLM intake layer that only reads plain English with a deterministic cost engine that applies five levers in order — model downgrade, prompt caching, batch pricing, smart routing, and Meterline committed capacity — across 22 models from six providers. The app is built with Next.js 16, persists in Supabase, sends leads by Resend, enforces its shared daily LLM budget in Upstash Redis, and fails closed in production when those dependencies are absent.

**Deployed URL:** <https://v5pw54av6mp3wrlxbxw4digxxe0qmztv.lambda-url.ap-south-1.on.aws/> (`/analyze` for the analyzer)

> **Deployment status — live, partially configured.** The URL above is a real AWS Lambda deployment (container image + Lambda Web Adapter + Function URL). Landing, the manual workload editor, **Load example numbers**, the deterministic cost engine, lever chart, per-line breakdown, and client-side draft persistence all work there today.
>
> No Supabase, Upstash, Resend, or OpenAI credentials were available when this was deployed, so the production build deliberately fails closed for the routes that need them: plain-English intake shows an honest fallback and points to the manual form / example loader, while share links, lead capture, email delivery, and `/r/[slug]` reports are unavailable on this URL. The tests and local development flow cover those paths with in-memory stores and a mock OpenAI-compatible server. Supplying the [environment variables](#environment-variables) on the Lambda function enables them without code changes.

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

No keys are needed to try the deterministic engine: open `/analyze`, click **Load example numbers**, then **Calculate my savings**. Plain-English intake and share/lead flows need the relevant keys below. In development and tests, missing Redis/Supabase fall back to in-process substitutes; production never does.

```bash
pnpm test        # 91 tests in 13 Vitest files, no network or credentials
pnpm lint
pnpm typecheck
pnpm build
pnpm start       # serve the production build
```

## Environment variables

| Variable | Needed for | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Public URLs, canonical tags, OG images, report links | Set to the public origin; static metadata and OG routes bake it in at build time. |
| `OPENAI_API_KEY` | Plain-English intake | Any OpenAI-compatible endpoint. Without it, intake returns a clear fallback to the manual form. |
| `OPENAI_BASE_URL` | Plain-English intake | Defaults to the OpenAI API; point at a compatible gateway or local mock if desired. |
| `INTAKE_MODEL` | Plain-English intake | Structured-output model name; defaults to `gpt-6-luna`. |
| `LLM_ENABLED` | Plain-English intake | Set `false` to switch intake off without removing keys. |
| `LLM_DAILY_BUDGET_USD` | Daily LLM cap | Defaults to 5; the app refuses values above the hard $5/day ceiling. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Rate limits + atomic daily LLM budget | **Required in production** for intake and lead routes. `KV_REST_API_URL` / `KV_REST_API_TOKEN` are also accepted. |
| `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`), `SUPABASE_SERVICE_ROLE_KEY` | Reports + lead storage | **Required in production** for `/api/reports` and `/api/leads`. Service-role key is server-only. Run `supabase/migrations/0001_init.sql` first. |
| `RESEND_API_KEY`, `EMAIL_FROM`, `LEAD_NOTIFY_EMAIL` | Transactional email | Optional: the lead is stored before email is attempted. `EMAIL_FROM` must be a verified Resend sender. |
| `IP_HASH_SALT` | Privacy | Salt for hashing client IPs used in rate-limit keys and lead records; use a long random value in production. |

### Full production checklist

1. Create a Supabase project and run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) in its SQL editor. RLS is enabled; the app uses the service-role key only on the server.
2. Create an Upstash Redis database and copy its REST URL and token. This backs per-IP rate limits and the atomic worst-case-then-reconcile $5/day LLM budget.
3. Verify a sending domain in Resend and choose the internal notification address.
4. Add an OpenAI-compatible API key, optional base URL, and intake model.
5. Set the variables on your host (for the current deployment, on the Lambda function) and set `NEXT_PUBLIC_SITE_URL` before building.

## Deploy

### AWS Lambda container (current deployment)

The image built by [`Dockerfile`](Dockerfile) runs the Next.js standalone server behind the AWS Lambda Web Adapter, exposed through a public Lambda Function URL. One-time setup creates the ECR repository, an execution role with CloudWatch Logs + ECR pull permissions, and a 512 MB / 30 s x86_64 Lambda function with a Function URL (`AuthType NONE`) and public invoke permissions. After that, deploy with:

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
3. **Production fails closed on shared state and hard budgets.** Rate limits and the $5/day cap need a shared atomic store, so production requires Upstash Redis; reports and leads require Supabase. The budget reserves worst-case cost atomically before the model call, reconciles actual usage after, and keeps the full reservation if usage is missing — a missing `usage` field can never reset spend to zero. Local in-memory substitutes exist only outside production.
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
