# Development Log

This is an honest engineering journal for TokenTrim. It was compiled on 2026-12-24 from actual Git commit timestamps, `BUILD_LOG.md`, the test/build output, AWS deployment records and live smoke checks. It is not a backdated record: the commit times are real IST timestamps, and work that was not done is marked as not done.

Tooling note: per `RETRO.md`, most implementation was done in OpenCode running DeepSeek V4.1 Flash, with web search/fetch for primary pricing and benchmark sources and human judgment on prices, credentials, deployment and customer conversations.

## 2026-12-19 — Day 1

No development work was done. The assignment was not started on Day 1.

## 2026-12-20 — Day 2: scaffold, engine, UI and bounded intake

| Time (IST) | Commit | Change |
| --- | --- | --- |
| 21:17 | `0812724` | Scaffold Next.js app with TypeScript and Tailwind |
| 21:20 | `f764a47` | Add sourced model catalog for six providers |
| 21:22 | `12ec417` | Add deterministic token-cost primitives with tests |
| 21:24 | `5de58ed` | Add ordered savings levers with no-double-count invariant tests |
| 21:25 | `3ed2c70` | Add Zod schemas for workload input and LLM intake output |
| 21:34 | `b0fb041` | Build landing page and analyzer UI with persisted workload form |
| 21:45 | `38cab32` | Add bounded AI intake, lead storage, and public shareable reports |
| 21:49 | `a4ac81a` | Distinguish disabled AI intake, keep budget cap conservative without usage, polish copy |
| 21:50 | `e1b9576` | Run lint, typecheck, tests and production build in CI on `main` |
| 22:01 | `42d6cde` | Align model tier placements with benchmark evidence and harden report test |

Engineering notes:
- Built the 22-model / six-provider catalog, pure TypeScript cost engine, persisted analyzer UI, public reports with OG/Twitter images, Supabase schema/RLS, Resend email path and GitHub Actions CI.
- Fixed a fail-closed budget bug found by a missing-`usage` test: reconciliation must keep the full worst-case reservation rather than treating missing token usage as zero cost.
- Corrected model tier placements after checking Artificial Analysis evidence instead of trusting provider lineup labels.
- Prompt iteration separated real-time chat from nightly batch work and stopped invented free-text model IDs through the closed schema enum.
- Continued pricing and benchmark research until roughly 23:40. Deployment credentials were still unavailable, so production remained fail-closed for intake, reports and leads.

## 2026-12-21 — Day 3: required docs, accessibility fixes, deployment and capture

| Time (IST) | Commit | Change |
| --- | --- | --- |
| 16:14 | `44c8b7b` | Raise step-number contrast and gate intake until the draft rehydrates |
| 16:14 | `8ab1946` | Document architecture, prompts, tier evidence, tests and the build log |
| 16:14 | `61de497` | Add landing copy, GTM, unit economics, metrics and retrospective |
| 16:43 | `127e10b` | Add a loadable example workload and clearer intake fallback |
| 16:43 | `386438e` | Package the app for AWS Lambda deployment |
| 16:43 | `361c1ca` | Add README, screenshots, demo video and deployed Lighthouse results |
| 16:45 | `90aaf8b` | Update retrospective test count and deployment status |

Engineering notes:
- Wrote the required root docs, including `MODEL_TIERS.md`, `PROMPTS.md`, `ARCHITECTURE.md`, `TESTS.md`, `LANDING_COPY.md`, `GTM.md`, `UNIT_ECONOMICS.md`, `METRICS.md`, `RETRO.md` and `BUILD_LOG.md`.
- Fixed the muted step-number contrast failure and disabled intake until persisted Zustand state rehydrated; added a one-click example workload so the analyzer works without an API key.
- Built `output: "standalone"`, the Lambda Web Adapter `Dockerfile` and `scripts/deploy-aws.sh`, then deployed `tokentrim` with a public Function URL and rebuilt with the public origin so canonical/OG URLs were correct.
- Captured eight screenshots (three from the live URL, five from a local mock-LLM flow), recorded and encoded the 65-second H.264 demo video, and measured real mobile Lighthouse results on the deployed URL: home 90–96 performance / 100 accessibility / 100 best practices / 100 SEO; `/analyze` 89 / 100 / 100 / 100.
- Learned that `NEXT_PUBLIC_SITE_URL` is baked into static metadata and OG routes at build time, and that Lambda cold start is about 2.8 s versus about 0.3 s warm.
- Live intake, reports, leads and email remained fail-closed because Supabase, Upstash, Resend and model credentials were still absent. Customer conversations were still uncollected.

## 2026-12-22 — Day 4: fail-closed fixes, Postgres backend and first live flow

| Time (IST) | Commit | Change |
| --- | --- | --- |
| 09:59 | `14f365e` | Fail closed without shared Redis on report and lead routes |
| 09:59 | `8973c61` | Add an honest customer-conversation template and link it from README |
| 10:01 | `cc501b9` | Record Day 4 fail-closed Redis fix and deployment |
| 10:51 | `8f9521d` | Add Postgres storage and shared-state backend for production |
| 10:51 | `46f0361` | Record Postgres backend, OpenRouter intake and live smoke test |

Engineering notes:
- Found and fixed a production gap: reports and leads could silently use per-instance memory rate limits when Supabase was configured without Upstash. Production now refuses shared-state fallback in the shared-state factory, with regression tests (91 tests at that point).
- Added direct Postgres support (`pg` + `src/lib/server/db.ts`): reports, leads and `llm_calls` use `DATABASE_URL`, and atomic `shared_counters` rows back rate limits and the worst-case-then-reconcile $5/day budget. Ran the idempotent migration against Supabase and verified the IPv4 transaction-pooler URL locally and from Lambda.
- Raised the intake completion cap to 2,500 tokens after a reasoning model spent the previous cap on hidden reasoning and returned empty content; added conservative pricing for gateway model IDs.
- Probed free routes first: OpenRouter had retired the free DeepSeek slug and TokenHarbor required a dashboard opt-in, so the deployment used OpenRouter's paid `deepseek/deepseek-v4.1-flash-1214` snapshot (about $0.17 left on that key). Generated `IP_HASH_SALT`, configured the Lambda environment and redeployed image `20261222051907`.
- Live smoke: `/` 200; `/api/intake` 200 in about 7s extracting two lines; `/api/reports` 201 with report/OG/Twitter pages 200; `/api/leads` 200 with `emailSent:false` because Resend was unconfigured. Verified Postgres rows and cleaned them up. Tests were 94 across 13 files; lint, typecheck and build were green.
- Resend remained unconfigured and real customer conversations remained uncollected.

## 2026-12-23 — Day 5: Bedrock experiment, budget hardening and draft-validation audit

| Time (IST) | Commit | Change |
| --- | --- | --- |
| 15:04 | `4464b1e` | Add AWS Bedrock Sonnet 5.6 intake provider |

Engineering notes:
- Implemented the Bedrock Converse provider with strict JSON-schema structured output, a cached client, one attempt, a 20-second abort, usage/error mapping and a provider dispatcher; added least-privilege IAM policy `tokentrim-bedrock-intake` and mocked-SDK tests (108 tests across 15 files at that point).
- Hardened the budget guard while pricing Bedrock: $2/$10 per 1M tokens for the global profile, +10% for regional/foundation IDs, ARN unwrapping, and the highest published catalog rate ($8/$40 per 1M) for unknown configured models instead of a flat $0.01.
- Probed Bedrock live and hit `INVALID_PAYMENT_INSTRUMENT` (`UNVERIFIED` AWS account contact), so production stayed on the OpenAI-compatible path. This provider was later removed on Day 6; the Day 5 work remains recorded in history.
- Deployed image `20261223093411` and smoke-tested `/`, `/analyze`, `/api/intake` (200 in about 12.5s, two lines), report/OG/Twitter pages and lead capture (`emailSent:false`); verified and deleted the smoke rows so all four tables returned to zero.
- Audited persisted Zustand hydration and confirmed corrupt or catalog-stale `localStorage` lines could crash `getModel`; started the validation fix completed on Day 6.
- No new credentials or customer notes arrived.

## 2026-12-24 — Day 6: hardening, IsoQuant switch, Bedrock removal and final verification

| Time (IST) | Commit | Change |
| --- | --- | --- |
| 15:15 | `90acc50` | Validate persisted analyzer drafts on hydration |
| 15:15 | `b3c5047` | Record Day 5 Bedrock provider work and live smoke |
| 15:18 | `3e66006` | Record Day 6 final audit and deployment |
| 15:29 | `6b9377d` | Switch intake to IsoQuant DeepSeek V4.1 Flash |
| 15:40 | `91159c9` | Drop Bedrock and document IsoQuant-only intake |
| 15:47 | `f9a981e` | Make IsoQuant the only intake provider |
| 15:49 | `84d87e4` | Record Bedrock removal and final IsoQuant-only redeploy |
| 21:34 | `9cfe17e` | Record first real customer conversation |
| 21:49 | `61af5ee` | Record remaining real customer conversations |
| 22:17 | `999c355` | Confirm verbatim customer conversation quotes |

Engineering notes:
- Completed draft hydration hardening: `mergePersistedState` validates persisted lines against the current catalog and schemas, repairs or drops stale/invalid fields, deduplicates IDs, caps lines, discards incompatible results and marks repaired drafts stale. Added 7 regression tests including real Zustand rehydration.
- Ran the six-day brief audit, re-ran lint/typecheck/tests/build, deployed image `20261224094540` and smoke-tested the then-current OpenRouter configuration, then cleaned the smoke rows.
- Switched to the user-supplied IsoQuant key: checked IsoQuant docs and `GET /v1/models` (60 input / 390 output / 5 cached-input nano-USD per token), confirmed `deepseek-v4.1-flash` serves revision 1214 and accepts strict `response_format` JSON schema, and priced its aliases at $0.06/$0.39 per 1M tokens in the budget guard. Updated Lambda env and deployed image `20261224095710`; live smoke returned a valid line in 7.24s, and the audit row recorded 1,764 prompt / 699 completion tokens with reconciled cost $0.000378. Cleaned smoke rows.
- After the user asked for a strictly IsoQuant codebase, removed the Bedrock provider, its tests, `@aws-sdk/client-bedrock-runtime` and `INTAKE_PROVIDER`; defaulted intake to `https://api.isoquant.ai/v1` and `deepseek-v4.1-flash`; deleted the `tokentrim-bedrock-intake` IAM policy and stale env key; redeployed image `20261224101709`. Final live smoke before cleanup: `/` 200, invalid intake 400 in 0.54s with no model call, valid intake 200 in 4.80s with `deepseek-v4.1-flash`, 1,753 prompt / 456 completion tokens, actual cost $0.000283; all four tables verified back at zero rows.
- Final pre-deadline verification at about 21:24 IST: latest commit on `main` matched `origin/main`, GitHub Actions CI was green, local lint/typecheck/**102 tests across 14 files**/production build passed, live `/` and `/analyze` returned 200 with the correct canonical origin, invalid intake returned 400 in 0.50s without LLM spend, a missing report returned 404, and `reports`, `leads`, `llm_calls`, `shared_counters` all had 0 rows. AWS config confirmed IsoQuant endpoint/model, no Bedrock policy and no Resend key.
- Recorded all three real customer conversations: Conversation 1 (Zevoid, Interchat; Discord, 2026-12-22), Conversation 2 (Devansh, OpenSec; WhatsApp, 2026-12-23) and Conversation 3 (Siddhant, OpenSec; WhatsApp, 2026-12-23). Notes are 200, 201 and 207 words; quotes for Conversations 2–3 were confirmed verbatim on 2026-12-24. Product-impact fields for Conversations 2–3 remain honestly marked “Nothing implemented yet” with the potential directions raised.
- The repository was confirmed public and renamed to `TokenTrim` at `https://github.com/akshutgoyal/TokenTrim`, with `main` synced and CI green.

## Known gaps at the end of Day 6

- Resend is not configured (no API key or verified sender), so `POST /api/leads` stores leads but returns `emailSent:false`; the email path is implemented and covered by tests.
- Pricing and tier placements are a dated 2026-12-20 snapshot, not a live price feed.
- The Bedrock provider was implemented and tested on Day 5 but never became live and was removed on Day 6.
- No additional paid intake probe was made during the final pre-deadline check.
