# Retrospective

## 1. The hardest bug you hit, and how you found it

The scariest bug was in the $5/day LLM budget guard. I wrote a test for a provider response that succeeds with a 200 but omits the `usage` object. It failed: after the call, the Redis spend counter was **0** even though a completion had been returned. That meant a provider (or proxy) that does not report token usage could let visitors spend past the daily cap.

I first suspected test leakage between cases, so I ran the file alone and cleared the in-memory Redis keys. It still failed. Next I suspected the Redis mock's reconciliation math, so I logged the reserved worst-case amount, the parsed usage fields, the return value of `actualIntakeCostUsd`, and every `reconcileBudget` call. The trace showed the reservation was made correctly, then reconciled down to zero because missing usage was being treated as zero cost.

The fix was to make cost accounting fail closed. `actualIntakeCostUsd` now returns `null` when `promptTokens` or `completionTokens` is missing, or when the configured model is not in the sourced catalog. The route only reconciles the reservation when that value is non-null; otherwise it leaves the full worst-case reservation in place and records the worst-case amount in `llm_calls`. Provider errors and timeouts still refund the reservation, because no completion was produced. I added the missing-usage test and a test that unknown models keep their full reservation. A later Day 5 audit found the original flat $0.01 fallback for unknown models was not actually conservative for frontier-priced models, so unknown models now reserve at the highest published input/output rate across the catalog and Bedrock ARNs unwrap to their published rates.

The lesson stuck: in a spend guard, the failure path is the product. A cheap default model and per-IP limits are not enough if the accounting can be talked down by an incomplete API response.

## 2. A decision you reversed during the week

I originally assigned quality tiers from each provider's lineup labels and marketing copy: flagship models became frontier, mid-tier became good-enough, and smallest became small. For example, Mistral calls Mistral Large 4 its “most capable model for agentic coding”, so I had it as frontier for four task types; Gemini 4 Neon sat in the mid lineup slot, so I had it downgraded to mid on code and agentic work.

While writing `MODEL_TIERS.md`, I forced myself to attach public benchmark evidence to every placement. That broke the lineup-based scheme. Artificial Analysis measured Mistral Large 4 at Intelligence Index 24.4, FrontierCode 0.150 and Terminal-Bench 0.247 — nowhere near the frontier band — while Gemini 4 Neon scored 59.1 on the Intelligence Index, 0.444 on FrontierCode, 0.652 on Terminal-Bench and 0.893 on AutomationBench. Keeping those placements would have told a “must-stay-frontier” user to trade down to Mistral Large 4, while refusing to recommend Gemini 4 Neon as a frontier alternative.

I reversed the placements: Gemini 4 Neon became frontier on all six tasks; Mistral Large 4, DeepSeek Flash and Mistral 5 Flash became mid; DeepSeek V4 Pro dropped to mid for code and agentic; Mistral Small 4 dropped to small for RAG; GPT-6.1 Terra was raised to mid for agentic work. I updated the engine tests, including a mismatch case that now recommends Neon. The lesson: a lineup slot is positioning, not measured capability.

## 3. How your intake prompt evolved

The input that broke the first version was the brief's own example: *“We run a support bot on GPT-4-class models, about 40k chats a month, long system prompt, and a nightly job that tags 200k tickets.”* The early prompt asked for “the model name” as free text and let the model decide how to split work. It returned `modelId: "GPT-4-class"` (or inconsistently `gpt-4o`), neither of which is in the catalog, and sometimes merged both jobs into one “support bot” line. A single line would have mis-priced caching and batch eligibility because the real-time chat and nightly tagging job have different traffic patterns.

The fix had four parts. First, the output schema now uses a closed enum of the 22 catalog model IDs and six provider IDs, so inventing a model fails schema validation. Second, the system prompt carries an explicit mapping table for legacy names — “GPT-4-class” maps to `gpt-6.2-sol` and is marked inferred — instead of trusting the model's memory. Third, Rule 1 requires one line per distinct workload and forbids merging real-time chat with nightly batch work; the token/share rules give numeric starting points rather than adjectives. Fourth, the response lists `inferredFields` and plain-English `assumptions`, which the UI shows as “Inferred” badges next to editable inputs. Zod re-checks provider/model consistency and all ranges after the call.

That paragraph now produces two lines: a support chat line on `gpt-6.2-sol` with real-time batch share 0 and an inferred token estimate, and a nightly tagging line with task `classification`, quality `good-enough`, batch share 1 and 200,000 requests. Strict structured output also forced all fields to be required, so I added normalization for empty `label`/`summary` strings and blank assumptions before Zod validation. A second LLM “repair” call was considered and rejected: it doubles cost and latency on the failure path.

## 4. How you used AI coding tools

I used **OpenCode**, an agentic coding CLI, running **DeepSeek V4.1 Flash**, for most of the implementation: scaffolding the Next.js app, writing the catalog, engine, API routes, Zod schemas and tests, drafting documentation, fetching provider pricing and benchmark pages, and driving a local browser for flow checks. I also used web search/fetch for the primary sources behind every price and tier claim. The work was done in small Conventional Commits, each preceded by lint, typecheck and tests.

I did not trust AI with the things that determine whether the product is honest. Final price numbers had to be read from official pricing pages and mirrored into `PRICING_SOURCES.md`; model tiers had to be backed by benchmark evidence rather than vibes; and the customer conversations are real interviews I have to run myself. I also kept secrets, deployment credentials and the final launch judgement to the human side.

The AI was wrong in a way that mattered, and the evidence caught it. In the first pass it tiered Mistral Large 4 as frontier based on Mistral's “most capable” marketing line, and placed Gemini 4 Neon below frontier for code and agentic work. When I cross-checked placements against Artificial Analysis scores, both contradicted the data. I reversed the tier map and updated the engine tests. A smaller AI mistake: it wrote a report test asserting the serialized row would not contain the string `"999999"`; the test failed because `optimizedMonthlyCost` legitimately serialized as `12.054359999999999`. I narrowed the assertion to the key pattern instead of weakening the privacy check.

## 5. Self-rating

- **Discipline: 6/10.** I missed Day 1 entirely and did most of the build in a focused block on Day 2 and Day 3; the commit history shows real progress, but starting a day late cost me slack before the deadline, and deployment credentials plus real customer conversations are still open.
- **Code quality: 8/10.** The engine is pure, typed, shared between browser and server, and covered by 108 tests including a catalog-wide no-double-counting invariant; a few components are larger than I would like and could be split further.
- **Design sense: 7/10.** The landing page, analyzer and report use a consistent custom Tailwind system with clear hierarchy, inferred-field badges and honest low-savings states; I would invest more in motion, edge-case empty states and visual polish once real usage exists.
- **Problem-solving: 8/10.** I traced the budget leak to missing-usage accounting and made it fail closed, and I used the no-double-count invariant to keep lever interactions honest; the remaining blockers are access and distribution, not debugging.
- **Product thinking: 7/10.** The product makes its reasoning checkable, treats low-savings users honestly and ties Meterline's CTA to a real threshold, but the entrepreneurial side is still lighter than the engineering: GTM and unit economics are reasoned models, not yet validated by three real conversations.
