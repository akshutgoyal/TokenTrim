# Model Quality Tiers

Quality tiers answer one question the deterministic engine must settle before it can recommend a cheaper model: **is this model good enough for this kind of work?**

Every model in `src/lib/catalog/models.ts` has a tier for each of the six task types:

| Tier | Meaning | Satisfies user quality bar |
| --- | --- | --- |
| **Frontier (F)** | Among the strongest models available for this task; safe replacement for a flagship when quality is non-negotiable. | `must-stay-frontier` |
| **Mid-tier (M)** | Strong production generalist; a credible step down from frontier when “good enough is fine.” | `good-enough` or `cheapest` |
| **Small (S)** | Cheapest class that can work for cost-first, high-volume tasks. | `cheapest that works` only |

Eligibility is a hard threshold: `must-stay-frontier` accepts only F, `good-enough` accepts F or M, and `cheapest that works` accepts any tier. The matrix below matches `taskTiers` in the catalog 1:1.

All sources were checked on **2026-12-20**. Tiering is a judgment call, not a lab measurement; where evidence conflicted, I preferred the placement that is **less likely to cause a silent quality regression** (for example, keeping a marginal model at mid rather than letting a “must stay frontier” user downgrade to it).

## Sources

- **[AA]** Artificial Analysis LLM Leaderboard and per-model pages — <https://artificialanalysis.ai/leaderboards/models> (composite Intelligence Index, FrontierCode 2.0, Terminal-Bench 4.1, HLE, AutomationBench-AA; I compared each model at its strongest published reasoning setting).
- **[OAI]** OpenAI model documentation — <https://developers.openai.com/api/docs/models>
- **[ANT]** Anthropic models overview — <https://platform.claude.com/docs/en/about-claude/models/overview>
- **[GEM]** Gemini model pages — [Carbon](https://aistudio.google.com/docs/models/gemini-4-carbon), [Neon](https://aistudio.google.com/docs/models/gemini-4-neon), [Helium](https://aistudio.google.com/docs/models/gemini-helium), [3.5 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)
- **[MIS]** Mistral model catalog and model pages — <https://docs.mistral.ai/getting-started/models/models_overview/>, [Mistral Large 4](https://docs.mistral.ai/models/mistral-large-4-0), [Mistral Small 4](https://docs.mistral.ai/models/model-cards/mistral-small-4-0-26-03), [Mistral 5 Flash](https://docs.mistral.ai/models/mistral-5-flash), [Mistral 5 Nano](https://docs.mistral.ai/models/mistral-5-nano)
- **[DS]** DeepSeek API docs and release notes — <https://api-docs.deepseek.com/quick_start/pricing>, [V4 Pro GA](https://api-docs.deepseek.com/news/news260813/), [V4.1-Flash-1214](https://api-docs.deepseek.com/news/news261214/)
- **[TOG]** Together AI model pages — [Kimi K3.1 Pro](https://www.together.ai/models/kimi-k3-1-pro), [GLM-5.3](https://www.together.ai/models/glm-5-3), [Muse Spark Open](https://www.together.ai/models/muse-spark-open), [Qwen3.5 9B](https://www.together.ai/models/qwen3-5-9b)

## Tier matrix

| Model | Provider | Chat | Class. | Summ. | Code | RAG | Agentic |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: |
| GPT-6.3 Astra | OpenAI | F | F | F | F | F | F |
| GPT-6.2 Sol | OpenAI | M | F | M | M | M | M |
| GPT-6.1 Terra | OpenAI | M | M | M | M | M | M |
| GPT-6 Luna | OpenAI | S | M | M | S | S | S |
| Claude Fable 5.2 | Anthropic | F | F | F | F | F | F |
| Claude Opus 5.5 | Anthropic | F | F | F | F | F | F |
| Claude Sonnet 5.5 | Anthropic | M | F | M | M | M | M |
| Claude Haiku 5.5 | Anthropic | S | M | M | S | S | S |
| Gemini 4 Carbon | Google | F | F | F | F | F | F |
| Gemini 4 Neon | Google | F | F | F | F | F | F |
| Gemini 4 Helium | Google | M | M | M | M | M | M |
| Gemini 3.5 Flash-Lite | Google | S | M | M | S | S | S |
| Mistral Large 4 | Mistral | M | M | M | M | M | M |
| Mistral Small 4 | Mistral | S | M | M | S | S | S |
| Mistral 5 Flash | Mistral | M | M | M | M | M | M |
| Mistral 5 Nano | Mistral | S | M | S | S | S | S |
| DeepSeek V4 Pro | DeepSeek | M | F | M | M | M | M |
| DeepSeek Flash (V4.1) | DeepSeek | M | M | M | M | M | M |
| Kimi K3.1 Pro | Together | M | M | M | F | M | F |
| GLM-5.3 | Together | M | M | M | F | M | M |
| Muse Spark Open 816B A42B | Together | M | M | M | M | M | M |
| Qwen3.5 9B | Together | S | M | S | S | S | S |

## Placement evidence and judgment calls

### OpenAI

- **GPT-6.3 Astra — F everywhere.** [AA] Intelligence Index 61.5 (#2 in the catalog), FrontierCode 2.0 0.484, Terminal-Bench 4.1 0.662, HLE 0.739, AutomationBench 0.824. [OAI] positions it as the flagship for the hardest projects.
- **GPT-6.2 Sol — M, classification F.** [AA] II 53.8, FrontierCode 0.444, Terminal-Bench 0.601. [OAI] calls it the everyday workhorse for coding and agents. It is clearly below Astra/Fable/Opus overall, so mid is the honest general tier. *Judgment:* classification is promoted to frontier because it is the highest-scoring non-flagship model on knowledge/reasoning accuracy at half the price of Astra, and structured extraction benefits from that headroom.
- **GPT-6.1 Terra — M everywhere.** [AA] II 47.0, FrontierCode 0.421, Terminal-Bench 0.566, AutomationBench 0.640; [OAI] positions it for fast visual reasoning, computer use and writing. Strong mid-tier, not frontier. *Reversal during build:* an earlier draft put Terra at small for agentic; AutomationBench 0.640 and Terminal-Bench 0.566 are too high for the cheapest class, so it was raised to mid.
- **GPT-6 Luna — S, classification/summarization M.** [AA] II 24.4, FrontierCode 0.252, Terminal-Bench 0.126; [OAI] positions it as the most efficient high-volume model. *Judgment:* its documented sweet spot (cheap, fast, high-volume short outputs) maps to classification and summarization, so those two are mid while harder reasoning tasks stay small.

### Anthropic

- **Claude Fable 5.2 — F everywhere.** [AA] II 61.6 (#1), FrontierCode 0.488, Terminal-Bench 0.616, HLE 0.802, SciCode 0.677. [ANT] positions it for demanding reasoning and long-horizon agentic work.
- **Claude Opus 5.5 — F everywhere.** [AA] II 55.1, FrontierCode 0.469, Terminal-Bench 0.591. [ANT] positions it for long-running agentic coding and knowledge work. It sits in the mid-price lineup slot at $4/$20, but capability is frontier.
- **Claude Sonnet 5.5 — M, classification F.** [AA] II 52.0, FrontierCode 0.419, Terminal-Bench 0.652; [ANT] positions it as the speed/intelligence balance. *Judgment:* Terminal-Bench is elite, but FrontierCode 0.419 and HLE 0.533 trail the frontier group, so code/agentic stay mid; classification is frontier for the same reliability reason as Sol.
- **Claude Haiku 5.5 — S, classification/summarization M.** [AA] II 34.1, Terminal-Bench 0.333. [ANT] explicitly recommends it for high-volume, latency-sensitive classification, extraction and routing, which supports mid for classification and summarization. Everything reasoning-heavy stays small.

### Google (Gemini)

- **Gemini 4 Carbon — F everywhere.** [AA] II 55.1, FrontierCode 0.406, Terminal-Bench 0.662, HLE 0.691, AutomationBench 0.775. [GEM] describes it as the strongest reasoning model for complex SWE, math, science and autonomous multi-step agents.
- **Gemini 4 Neon — F everywhere.** [AA] II 59.1, FrontierCode 0.444, Terminal-Bench 0.652, HLE 0.713, AutomationBench 0.893 — top-three in the catalog on every one of those. [GEM] calls it “frontier-level intelligence” for complex SWE, knowledge work and science. *Reversal during build:* it was previously limited to Frontier on four tasks and mid on code/agentic; that contradicted both [GEM] and [AA] and made the engine under-recommend it.
- **Gemini 4 Helium — M everywhere.** [AA] II 54.8, FrontierCode 0.402, Terminal-Bench 0.616, AutomationBench 0.852 — close to frontier. *Judgment:* [GEM] slots it below Carbon as the speed/efficiency model for high-volume workloads and parallel subagents, and its scores sit just under the frontier cut. Keeping it mid avoids telling a “must stay frontier” user they can safely swap a Carbon/Opus workflow for Helium; it remains the best-credentialed mid-tier model.
- **Gemini 3.5 Flash-Lite — S, classification/summarization M.** [AA] has no composite for this non-reasoning model and shows FrontierCode 0.060, Terminal-Bench 0.010; [GEM] positions it for high-throughput, low-cost extraction and document parsing. That supports mid for classification/summarization and small elsewhere.

### Mistral

- **Mistral Large 4 — M everywhere.** [MIS] calls it Mistral’s “most capable model for agentic coding and cybersecurity,” but [AA] measures II 24.4, FrontierCode 0.150 and Terminal-Bench 0.247 — well below the frontier band. *Judgment:* “most capable” is lineup-relative. Calling it frontier would let `must-stay-frontier` users trade a top model for a large measured drop, so it is mid across the board. *Reversal during build:* an earlier draft marked it frontier for chat, classification, summarization and RAG.
- **Mistral Small 4 — S, classification/summarization M.** [AA] shows no composite; GPQA 0.769 in reasoning mode but Terminal-Bench 4.1 0.000 and tau2-bench 0.412. [MIS] describes it as a hybrid instruct/reasoning/coding model. Mid for short structured tasks (classification/summarization) is already generous; RAG was moved from mid to small during the tier audit because weak reasoning/tool-use evidence does not justify recommending it for grounded Q&A.
- **Mistral 5 Flash — M everywhere.** [AA] II 36.7, FrontierCode 0.249, Terminal-Bench 0.444, AutomationBench 0.793; [MIS] describes it as balancing “frontier intelligence, speed, and cost” for agentic/coding work. *Judgment:* 36.7 is not frontier, but it dominates Mistral Large 4 on [AA] at roughly one-third the price. Mid everywhere makes it the value pick for cost-sensitive non-frontier traffic.
- **Mistral 5 Nano — S, classification M.** [AA] II 33.3, Terminal-Bench 0.328, AutomationBench 0.752; [MIS] targets high-volume, latency- and cost-sensitive reasoning/agentic tasks. *Judgment:* strong for its size but still the budget option; classification is promoted to mid because it is cheap enough to use for high-volume extraction.

### DeepSeek

- **DeepSeek V4 Pro — M, classification F.** [DS] describes V4 Pro GA as its expert model with major agent upgrades; [AA] records GPQA Diamond 0.928, SciCode 0.510, but FrontierCode 0.171 and Terminal-Bench 4.1 0.141 (no composite II published for this variant). *Judgment:* the GPQA/SciCode accuracy supports frontier classification, while the weak agentic/coding harness scores mean code and agentic stay mid despite the release notes. *Reversal during build:* code and agentic were previously frontier.
- **DeepSeek Flash (V4.1) — M everywhere.** [AA] II 37.7, FrontierCode 0.284, Terminal-Bench 0.530, AutomationBench 0.758; [DS] V4.1-Flash-1214 notes improved agent capability. It is mid, not small: its measured scores are in the same band as Mistral 5 Flash. *Reversal during build:* it was previously small for agentic and mid only on five tasks.

### Together AI (open-weight)

- **Kimi K3.1 Pro — M, code/agentic F.** [AA] II 43.1, Terminal-Bench 4.1 0.682 (highest in the catalog), SciCode 0.608, AutomationBench 0.732, but FrontierCode 0.255 and HLE 0.373. [TOG] describes it as Moonshot’s most capable 3T-class open-weight model for full-project coding and long-horizon engineering. *Judgment:* frontier for agentic and code (harness/coding evidence is top-tier), mid for chat/knowledge tasks where its composite is below frontier.
- **GLM-5.3 — M, code F.** [TOG] describes it as Z.ai’s “frontier coding model,” trained on long-horizon expert engineering tasks; [AA] (GLM-5.3 page, archived) shows SciCode 0.590, Terminal-Bench 2.1 0.839, GPQA 0.917, but FrontierCode 2.0 0.216 and no published composite. *Judgment:* the provider claim plus SciCode/TB2.1 support code frontier; there is not enough independent evidence for agentic frontier, so agentic stays mid.
- **Muse Spark Open 816B A42B — M everywhere.** [TOG] and Meta market it as a coding-optimized open-weight model for agentic workflows, but [AA] (Xhigh) shows FrontierCode 0.076, Terminal-Bench 4.1 0.081, HLE 0.263 (SciCode 0.584, GPQA 0.890). *Judgment:* independent agentic/coding evidence does not support a frontier or even specialist code placement; mid everywhere reflects a capable generalist with unproven agentic claims.
- **Qwen3.5 9B — S, classification M.** [TOG] lists a 9B multimodal model with 262K context, tool calling and 201 languages; [AA] shows tau2-bench 0.851 (non-reasoning) / 0.868 (reasoning) and GPQA 0.786, but Terminal-Bench 4.1 0.005 and SciCode 0.295. *Judgment:* tau2-bench supports mid for classification/structured tasks; code and multi-step agentic are clearly small.

## What the tiers are not

- They are **not** a claim that models within a tier are equivalent. The engine always ranks eligible models by actual token price for the user’s exact input/output mix, then breaks ties by higher tier, provider and id so results are deterministic.
- They do **not** cover fine-tuning, vision, audio, long-context surcharges (e.g. Anthropic’s >100k-token Haiku pricing) or enterprise-negotiated rates. Those are listed as open limitations in the README and FAQ.
- Artificial Analysis does not publish a composite for several models (Mistral Large 4 at Medium reasoning, Small 4, V4 Pro, Qwen3.5 9B, Muse Spark Open, GLM-5.3). For those, I used task-level benchmark scores plus provider documentation and said so above rather than inventing a composite.

*Tier placements last audited: 2026-12-20, commit `42d6cde`.*
