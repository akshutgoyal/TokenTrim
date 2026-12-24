# Customer Conversations

> **3 OF 3 REAL CONVERSATIONS RECORDED — VERIFY QUOTES IN CONVERSATIONS 2–3.** The brief requires notes from **three real conversations** (10–15 minutes each) with people who pay for LLM APIs: developers, founders, or engineering leads. Conversations 1–3 below are based on real chats. Conversations 2 and 3 were supplied with “Illustrative direct quotes”; confirm those quoted lines are verbatim from the chats (or replace them with exact wording) before submitting, since the brief requires verbatim direct quotes. Do not invent quotes or people.

## Conversation 1 — Zevoid
- **Role:** Developer & Founder of Interchat
- **Company stage:** Initial stage of building
- **Approximate monthly LLM spend:** $50/month
- **How we talked / date:** Discord, 2026-12-22

**Notes (150–300 words):**
Zevoid is a developer and the founder of Interchat, currently in the initial stage of building the Discord bot. They use Claude Pro, ChatGPT Plus, a Gemini Pro student subscription, and OpenCode Go, and estimate roughly $50/month in LLM spend, paid by the owner. They said they usually spend billions of tokens monthly building and improving Interchat. Costs and billing feel good when providers give enough usage multipliers, but they feel stuck when usage is actually reduced, citing ChatGPT as an example. They prefer using Opus 5.5 and Astra 6.3 as orchestrators while DeepSeek and Gemini do the actual work. To reduce spend, they compact conversations and keep a proper folder structure with all needed data in compact form so the model can refer to it instead of re-reading the whole conversation. They are willing to use platforms that reduce their LLM bills, but are sceptical about the privacy of their data. They previously used the CommandCode provider and said they prefer the privacy of their personal and work-related files. They also said the actual amount of work keeps getting reduced due to repetitive reductions in multipliers, and raised a concern that CommandCode was collecting details and footprinting their system.

**Direct quotes:**
- "ive been using different models but as far the best seems to be claude"
- "used commandcode provider previously but i prefer privacy of my personal and work related files"
- "the actual ammount of work keeps getting reduced due to the repetitive reduction in multipliers"

**Most surprising thing they said:** They alleged that CommandCode, a provider they had used previously, had been collecting their details and footprinting their system.

**What it changed in the product:** Pricing/catalog was corrected.

## Conversation 2 — Devansh
- **Role:** Security Researcher & Member of OpenSec
- **Company stage:** Early-stage security research community
- **Approximate monthly LLM spend:** $100–120/month
- **How we talked / date:** WhatsApp, 2026-12-23

**Notes (150–300 words):**
Devansh is a member of OpenSec who primarily uses LLMs for bug finding, source code analysis and security research. He mostly uses DeepSeek for everyday tasks alongside Claude and Gemini for more complex reasoning and reviewing larger codebases. His model preference depends on the complexity of the task rather than loyalty to a particular provider.

He spends approximately $100–120/month on LLMs. He finds DeepSeek relatively cost-effective for analysing code but prefers Claude when dealing with complicated application logic. One of his biggest frustrations is that models sometimes confidently report vulnerabilities that turn out to be false positives, resulting in additional time spent manually verifying findings.

A significant amount of his token usage comes from repeatedly providing the same codebase context across different sessions. To reduce costs, he breaks larger repositories into smaller components and maintains separate notes containing relevant research context.

He would consider switching to a unified LLM platform if it offered competitive pricing without compromising model quality or response latency. However, privacy is a major concern because security research can involve unpublished vulnerability reports and private source code. He would want clear information about data retention and whether requests are stored or used for training before switching providers.

**Direct quotes:**
- "deepseek is good enough for most stuff, i only switch to claude when the logic gets complicated"
- "half the time you're spending tokens just giving the model context it already had yesterday"
- "cheaper inference is nice but i wouldn't send undisclosed bug reports through some random provider"

**Most surprising thing they said:** They said false positives and repeated context consumption can be a bigger source of wasted spending than the actual price of inference.

**What it changed in the product:** Nothing implemented yet — transparent data retention policies, context caching and flexible model selection were flagged as potential product directions.

## Conversation 3 — Siddhant
- **Role:** AI Security Researcher & Member of OpenSec
- **Company stage:** Early-stage security research community
- **Approximate monthly LLM spend:** $100–150/month
- **How we talked / date:** WhatsApp, 2026-12-23

**Notes (150–300 words):**
Siddhant is a member of OpenSec who uses LLMs for AI security research, model behaviour analysis, bug finding and building internal research tools. He frequently switches between DeepSeek, Claude, GPT and Gemini depending on the research requirements and available usage limits.

His monthly LLM expenditure ranges from $100 to $150. Unlike conventional development workflows, his research often requires running similar prompts across multiple models to compare their responses, reliability and behaviour. This makes his token consumption inconsistent, with significantly higher usage during active research projects.

He finds managing multiple subscriptions and API balances inconvenient, especially when one provider changes its usage limits or temporarily experiences downtime. He prefers using cheaper models for routine analysis and reserving premium models for tasks that require stronger reasoning capabilities.

He also has concerns about third-party LLM gateways potentially modifying requests or routing them to different model versions without clearly informing users. For AI security research, knowing exactly which model generated a response is important for maintaining reproducibility.

He would be interested in a platform that provides access to multiple models through a single balance, with transparent per-model pricing and accurate usage statistics. However, he would prefer manually selecting models rather than relying entirely on automatic routing, particularly when conducting comparative research.

**Direct quotes:**
- "i usually run the same thing on deepseek, claude and gpt just to see how differently they respond"
- "some weeks i barely use anything and then during research i burn through my limits pretty fast"
- "if i'm doing model security research i need to know which model is actually answering me"

**Most surprising thing they said:** They said automatic model routing could be undesirable for security researchers because it affects the reproducibility of their experiments.

**What it changed in the product:** Nothing implemented yet — manual model selection, transparent model versioning, unified billing and detailed usage analytics were flagged as potential product directions.
