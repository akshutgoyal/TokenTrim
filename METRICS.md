# Metrics

## North Star: qualified reports per month

A **qualified report** is a completed calculation with at least one workload line and **≥$1,000/month of modelled savings** — the point where the result is materially useful to the visitor and worth a Meterline conversation.

Daily active users is the wrong metric: most people evaluate an LLM bill at launch, after a bill spike, at budget time or at renewal, then come back months later. Qualified reports measures both halves of the product in one number: the visitor got a defensible saving, and Meterline got a sales-qualified signal. Raw traffic and signups can rise while this number stays flat, which is exactly the failure mode a lead-generation tool must avoid.

## Three input metrics

1. **Cold visit → completed report rate** (target 10–15%). This is the top of the value loop: does the landing page and the manual/AI intake get someone to a real result? Track by source (HN, Reddit, newsletter, referral, direct) so channel quality is visible, not just total sessions.
2. **Intake start → valid calculation rate** (target ≥70% for AI starts). A visitor who presses "Extract workload" should end up reviewing lines and calculating. Track AI success, 422 invalid output, timeout and manual-fallback usage separately; a high fallback rate means the prompt or UI is adding friction, not intelligence.
3. **Qualified report → lead rate** (target ≥15% call requests, ≥10% any lead). Of qualified reports, how many submit a Meterline call, email-the-report or price-drop request? This is the direct driver of pipeline and tells us whether the CTA is credible or pushy.

## What I would instrument first

Before adding third-party analytics, instrument the funnel we already own:

- **Server-side events** for `llm_call` (already in `llm_calls` with status, cost and latency), `report_created` and `lead_created` (intent only, never email in analytics). This gives AI reliability, cost per completed report and lead conversion without cookies.
- **Client-side events** for `analysis_calculated`, `report_shared`, `intake_started` and `intake_failed_reason` via a cookieless tool or tiny first-party endpoint, with UTM parameters and referrer.
- **A weekly unit-cost check**: LLM spend ÷ completed reports (well under $0.01 today against the $5/day ceiling) and database rows per report.

No session replay or ad pixels: they would undermine the “nothing leaves this page until you ask” promise and hurt mobile page weight.

## What number would make me change direction

After two launch pushes (about eight weeks, ≥400 completed reports), if **qualified reports stay below 20/month** or **fewer than 10% of qualified reports request a call or leave an email**, I would stop optimising self-serve traffic and change the model: reposition TokenTrim as an account-based sales tool Meterline reps run on prospect workloads, or make price-drop alerts the primary retention loop. A second signal: if **over 70% of completed reports show <$50/month savings**, the audience is too small; change targeting toward larger inefficient workloads before spending more on distribution.
