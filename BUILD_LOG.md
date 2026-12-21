# Build Log

Six-day window: 19–24 December 2026. All times IST. Hours are focused working time estimated from my shell/tool history and commit timestamps, not padded.

## Day 1 — 2026-12-19
**Hours worked:** 0
**Shipped today:** Nothing — did not start the assignment on Day 1.
**Learned:** Nothing shipped; starting a day late cost me slack before the deadline, which is why I worked through the night of the 20th and the daytime of the 21st.
**Stuck on:** Getting started; Day 1 slipped.
**Tomorrow:** Scaffold the app, pick a sourced model catalog with time to verify prices, and build the deterministic cost engine test-first.

## Day 2 — 2026-12-20
**Hours worked:** ~3
**Shipped today:** Scaffolded Next.js 16.5.3 + TypeScript strict + Tailwind 4.3.3 + Zustand + Zod + Vitest in ten Conventional Commits (21:17–22:01): sourced 22-model / six-provider catalog (`PRICING_SOURCES.md`), deterministic cost engine with five ordered levers and no-double-count invariant tests, Zod schemas for workloads and LLM intake, persisted analyzer UI (landing page, intake panel, workload editor, results view, lever chart, comparison table, share/lead actions), bounded AI intake API (closed model enum, prompt + JSON schema, IP rate limits, `$5/day` Redis budget guard with worst-case reservation and reconciliation), Supabase schema + RLS, Resend transactional email, public `/r/[slug]` reports with dynamic OG and Twitter images, and a GitHub Actions CI workflow. Aligned tier placements to Artificial Analysis benchmark evidence (`42d6cde`). Continued pricing and benchmark research until ~23:40.
**Learned:** A daily LLM cap has to fail closed: when a provider response omitted `usage`, reconciliation drove the spend counter to zero; treating missing usage as "keep the full reservation" fixed it. Also, provider lineup labels are marketing — Gemini 4 Neon was underplaced and Mistral Large 4 overplaced until I checked benchmark scores. The brief's own example description ("support bot on GPT-4-class models … nightly tagging job") exposed two prompt bugs: invented free-text model IDs and merging two workloads into one line.
**Stuck on:** No deployment credentials (Vercel/Supabase/Upstash/Resend/OpenAI) were available, so production still failed closed for intake, leads and reports; live deployment was deferred.
**Tomorrow:** Write the required root documents, run a local production build and browser flow with a mock LLM, tune Lighthouse mobile, and produce screenshots plus a demo video.

## Day 3 — 2026-12-21
**Hours worked:** ~4
**Shipped today:** Wrote `MODEL_TIERS.md`, `PROMPTS.md` (verbatim prompt + JSON schema + failed approaches), `ARCHITECTURE.md`, `TESTS.md`, `LANDING_COPY.md`, `GTM.md`, `UNIT_ECONOMICS.md`, `METRICS.md`, `RETRO.md` and this log; verified with `pnpm test` (12 files / 86 tests), `pnpm lint`, `pnpm typecheck` and `pnpm build`. Fixed Lighthouse contrast failures (muted step numbers at 3.29:1), extracted shared `useHydrated` and disabled the intake extract button until the persisted Zustand draft rehydrates so a fast submit cannot fire a native form GET. Ran the full browser flow against a local mock OpenAI-compatible server: example → extract 2 lines → calculate ($1,360/mo saved) → book Meterline call → public report without PII → OG image → reload persistence → zero console errors. Recorded the demo video and captured screenshots from a production build. Lighthouse mobile on the local production build: home 86–92 performance / 100 a11y / 100 best-practices / 100 SEO; `/analyze` 91 / 100 / 100 / 100.
**Learned:** Pre-hydration interactive controls are a real bug class in a persisted-form app: the button looked enabled before React attached. Server-rendered pages still pay ~150 KiB of JS for React/Next hydration, so performance margin is thinner than expected on mobile; removing the largest cost would require moving the landing page off Next or heavy client-code splitting, which is not worth it for a tool that benefits from Next's metadata and OG routes. Running Lighthouse with background dev servers stopped matters — CPU contention moved the home score by 6 points.
**Stuck on:** Still no deployment credentials, so the live URL and deployed Lighthouse run are blocked. Three real customer conversations have not happened yet — I will not invent them. Days 4–6 of this log will be filled in on those calendar days, not backdated.
**Tomorrow:** Deploy once credentials exist (or as far as local-only checks allow), run Lighthouse on the deployed URL, retake screenshots there, and collect three real customer conversations.
