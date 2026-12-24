# Pricing Sources

All prices used by the TokenTrim cost engine, in USD per 1M tokens (USD / MTok).
Every price below was read from the provider's official pricing page on **2026-12-20**
and is mirrored in code in `src/lib/catalog/models.ts`.

Scope notes:

- Prices are **standard, short-context list prices** for current-generation text models.
  Long-context premiums, priority/fast tiers, regional uplifts, and promotional rates
  are not modelled.
- "Cached input" is the provider's price for reading a repeated prefix from its prompt
  cache. "Cache write" is the write price where the provider charges one; where no write
  premium exists, the standard input price is used.
- "Batch" prices apply only where the provider actually offers a batch discount on the
  listed model. Where no batch discount is listed, batch savings are treated as zero.
- DeepSeek publishes peak and off-peak rates. We use **peak** rates (conservative);
  off-peak is 50% lower.

## OpenAI

Source: <https://developers.openai.com/api/docs/pricing> — checked 2026-12-20 (Standard tier, short context; 30-minute cache-write rate; Batch table).

- gpt-6.3-astra: input $8.00 / output $40.00 per 1M tokens — <https://developers.openai.com/api/docs/pricing> — checked 2026-12-20
- gpt-6.2-sol: input $2.00 / output $10.00 per 1M tokens — <https://developers.openai.com/api/docs/pricing> — checked 2026-12-20
- gpt-6.1-terra: input $1.00 / output $5.00 per 1M tokens — <https://developers.openai.com/api/docs/pricing> — checked 2026-12-20
- gpt-6-luna: input $0.10 / output $0.50 per 1M tokens — <https://developers.openai.com/api/docs/pricing> — checked 2026-12-20
- Prompt caching (cached input): gpt-6.3-astra $0.40, gpt-6.2-sol $0.10, gpt-6.1-terra $0.05, gpt-6-luna $0.01 per 1M tokens — <https://developers.openai.com/api/docs/pricing> — checked 2026-12-20
- Prompt caching (30m write): gpt-6.3-astra $10.00, gpt-6.2-sol $2.50, gpt-6.1-terra $1.25, gpt-6-luna $0.125 per 1M tokens — <https://developers.openai.com/api/docs/pricing> — checked 2026-12-20
- Batch pricing: gpt-6.3-astra $4.00 / $20.00, gpt-6.2-sol $1.00 / $5.00, gpt-6.1-terra $0.50 / $2.50, gpt-6-luna $0.05 / $0.25 (input / output) — <https://developers.openai.com/api/docs/pricing> — checked 2026-12-20
- Batch + cached input: $0.20 / $0.05 / $0.025 / $0.005 for Astra / Sol / Terra / Luna — <https://developers.openai.com/api/docs/pricing> — checked 2026-12-20

## Anthropic

Source: <https://platform.claude.com/docs/en/about-claude/pricing> — checked 2026-12-20 (Model pricing, prompt caching, batch processing).

- claude-fable-5.2: input $8.00 / output $40.00 per 1M tokens — <https://platform.claude.com/docs/en/about-claude/pricing> — checked 2026-12-20
- claude-opus-5.5: input $4.00 / output $20.00 per 1M tokens — <https://platform.claude.com/docs/en/about-claude/pricing> — checked 2026-12-20
- claude-sonnet-5.5: input $2.00 / output $10.00 per 1M tokens — <https://platform.claude.com/docs/en/about-claude/pricing> — checked 2026-12-20
- claude-haiku-5.5: input $0.10 / output $0.50 per 1M tokens (prompts up to 100,000 tokens) — <https://platform.claude.com/docs/en/about-claude/pricing> — checked 2026-12-20
- Prompt caching: write $10.00 / read $0.20 (Fable 5.2), write $5.00 / read $0.20 (Opus 5.5), write $2.50 / read $0.10 (Sonnet 5.5), write $0.125 / read $0.01 (Haiku 5.5) per 1M tokens. Writes are the 5-minute cache tier; 1-hour writes are $16.00 / $8.00 / $4.00 / $0.20. — <https://platform.claude.com/docs/en/about-claude/pricing> — checked 2026-12-20
- Batch pricing: 50% off input and output — Fable 5.2 $4.00 / $20.00, Opus 5.5 $2.00 / $10.00, Sonnet 5.5 $1.00 / $5.00, Haiku 5.5 $0.05 / $0.25 — <https://platform.claude.com/docs/en/about-claude/pricing> — checked 2026-12-20
- Batch and prompt caching stack multiplicatively, so batch cached-input prices are half of the standard cache-read price ($0.10 / $0.10 / $0.05 / $0.005) — <https://platform.claude.com/docs/en/about-claude/pricing> — checked 2026-12-20

## Google (Gemini)

Source: <https://ai.google.dev/gemini-api/docs/pricing> — checked 2026-12-20 (Standard paid tier; Batch tables). Gemini 4 models use implicit caching (cache read price shown; no separate write premium today).

- gemini-4-carbon: input $4.00 / output $20.00 per 1M tokens; context caching (implicit) $0.20; batch $2.00 / $10.00, batch caching $0.10 — <https://ai.google.dev/gemini-api/docs/pricing> — checked 2026-12-20
- gemini-4-neon: input $3.00 / output $15.00 per 1M tokens; context caching (implicit) $0.15; batch $1.50 / $7.50, batch caching $0.075 — <https://ai.google.dev/gemini-api/docs/pricing> — checked 2026-12-20
- gemini-4-helium: input $1.50 / output $7.50 per 1M tokens; context caching (implicit) $0.075; batch $0.75 / $3.75, batch caching $0.0375 — <https://ai.google.dev/gemini-api/docs/pricing> — checked 2026-12-20
- gemini-3.5-flash-lite: input $0.30 / output $2.50 per 1M tokens; context caching $0.03 plus $1.00 per 1M tokens per hour storage (storage fee not modelled); batch $0.15 / $1.25, batch caching $0.015 — <https://ai.google.dev/gemini-api/docs/pricing> — checked 2026-12-20
- Note: Google announces that cache writes on Gemini 4 models cost 1.25x input starting 2027-01-12; not effective on the checked date. — <https://ai.google.dev/gemini-api/docs/pricing> — checked 2026-12-20

## Mistral

Source: <https://docs.mistral.ai/inference/pricing> and <https://mistral.ai/pricing> — checked 2026-12-20 (Standard tier, USD; batch = 50% reduction per Mistral FAQ).

- mistral-large-4: input $0.70 / output $2.10 per 1M tokens; cached input $0.07; batch $0.35 / $1.05, batch cached $0.035 — <https://docs.mistral.ai/inference/pricing> — checked 2026-12-20
- mistral-small-4: input $0.15 / output $0.60 per 1M tokens; no cached-input price listed; batch $0.075 / $0.30 — <https://docs.mistral.ai/inference/pricing> — checked 2026-12-20
- mistral-5-flash: input $0.21 / output $0.60 per 1M tokens; cached input $0.025; batch $0.105 / $0.30, batch cached $0.0125 — <https://docs.mistral.ai/inference/pricing> — checked 2026-12-20
- mistral-5-nano: input $0.105 / output $0.30 per 1M tokens; cached input $0.0125; batch $0.0525 / $0.15, batch cached $0.00625 — <https://docs.mistral.ai/inference/pricing> — checked 2026-12-20

## DeepSeek

Source: <https://api-docs.deepseek.com/quick_start/pricing> — checked 2026-12-20 (peak rates used; off-peak is half price; no batch discount listed).

- deepseek-v4-pro: input $1.32 (cache miss) / output $3.96 per 1M tokens (peak); cache hit $0.044; off-peak $0.66 / $1.98 / $0.022 — <https://api-docs.deepseek.com/quick_start/pricing> — checked 2026-12-20
- deepseek-flash (DeepSeek-V4.1-Flash-1214): input $0.30 (cache miss) / output $1.20 per 1M tokens (peak); cache hit $0.006; off-peak $0.15 / $0.60 / $0.003 — <https://api-docs.deepseek.com/quick_start/pricing> — checked 2026-12-20
- Note: DeepSeek's current API exposes two models (Flash and V4 Pro); no batch pricing is listed. Peak hours are 01:00–04:00 and 06:00–10:00 UTC Monday–Friday — <https://api-docs.deepseek.com/quick_start/pricing> — checked 2026-12-20

## Intake models (budget guard only)

These provider model ids are used by `POST /api/intake`, not offered in the cost-engine catalog. They power the worst-case reservation and actual-cost reconciliation for the hard $5/day cap. The live deployment uses **IsoQuant only**; the Bedrock and OpenRouter entries remain for the dormant optional provider and supported fallback code paths.

- AWS Bedrock Claude Sonnet 5.6 (dormant optional provider) — global inference profile `global.anthropic.claude-sonnet-5-6`: input $2.00 / output $10.00 per 1M tokens; cache read $0.10; 5-minute cache write $2.50; batch $1.00 / $5.00 — `aws bedrock list-foundation-model-agreement-offers --region ap-south-1 --model-id anthropic.claude-sonnet-5-6` (offer `offer-fzx3gfvft66rs`), <https://aws.amazon.com/bedrock/pricing/> — checked 2026-12-22
- AWS Bedrock Claude Sonnet 5.6 (dormant optional provider) — regional endpoints (e.g. `in.anthropic.claude-sonnet-5-6`, foundation model `anthropic.claude-sonnet-5-6`): +10% over global — input $2.20 / output $11.00 per 1M tokens; cache read $0.11; 5-minute cache write $2.75; batch $1.10 / $5.50 — same offer rate card — checked 2026-12-22
- IsoQuant gateway (`INTAKE_PROVIDER=openai`, current live deployment) `deepseek-v4.1-flash` and its documented aliases (`deepseek-v4.1-flash-1214`, `deepseek-v4.1-flash-1017-fast`, `deepseek-v4.1-flash-1017`): input $0.06 / output $0.39 per 1M tokens; cached input $0.005 per 1M tokens — `GET https://api.isoquant.ai/v1/models` reports `input_nano_usd_per_token: 60`, `output_nano_usd_per_token: 390`, `cached_input_nano_usd_per_token: 5`, and <https://isoquant.ai/docs> lists the aliases at the same price — checked 2026-12-24
- OpenRouter gateway (`INTAKE_PROVIDER=openai`, supported fallback, not live) `deepseek/deepseek-v4.1-flash` and `deepseek/deepseek-v4.1-flash-1214`: input $0.30 / output $1.20 per 1M tokens (DeepSeek peak list rates) — <https://api-docs.deepseek.com/quick_start/pricing> — checked 2026-12-22
- Budget reservation assumes the full 2,500 output tokens; actual cost is reconciled from provider-reported input/output usage (`usage.prompt_tokens` / `usage.completion_tokens` on the live OpenAI-compatible path, or Converse `usage.inputTokens` / `usage.outputTokens` for the dormant Bedrock code). The live Lambda runs the OpenAI-compatible IsoQuant path (`deepseek-v4.1-flash`) only; Bedrock was skipped after AWS reported the Sonnet 5.6 model agreement as `ERROR: INVALID_PAYMENT_INSTRUMENT` (checked 2026-12-23).

## Together AI (open-weight models)

Source: <https://www.together.ai/pricing> (Serverless Inference, price per 1M tokens) and <https://docs.together.ai/docs/batch-inference> — checked 2026-12-20. Together's 50% batch discount applies only to selected audio models, so chat-model batch savings are treated as zero.

- kimi-k3.1-pro: input $2.00 / output $10.00 per 1M tokens; cached input $0.20; no batch discount — <https://www.together.ai/pricing> — checked 2026-12-20
- glm-5.3: input $1.26 / output $3.96 per 1M tokens; cached input $0.234; no batch discount — <https://www.together.ai/pricing> — checked 2026-12-20
- muse-spark-open (Muse Spark Open 816B A42B): input $1.25 / output $4.25 per 1M tokens; cached input $0.15; no batch discount — <https://www.together.ai/pricing> — checked 2026-12-20
- qwen3.5-9b (Qwen3.5 9B): input $0.17 / output $0.25 per 1M tokens; no cached-input price listed; no batch discount — <https://www.together.ai/pricing> — checked 2026-12-20
- Batch discount scope: only `openai/whisper-large-v3` and `nvidia/parakeet-tdt-0.6b-v3` receive 50% off batch rates — <https://docs.together.ai/docs/batch-inference> — checked 2026-12-20
