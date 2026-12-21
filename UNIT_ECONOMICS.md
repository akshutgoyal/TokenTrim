# Unit Economics

Rough numbers with stated assumptions. The goal is not precision; it is to check whether a free analyzer can pay for itself through Meterline committed-capacity contracts.

## What a converted customer is worth to Meterline

Assumptions:

- **Average committed-capacity contract: $2,000/month** (range roughly $1,000–$8,000; the Meterline CTA appears when modelled savings exceed $1,000/month, which implies current API spend well above that).
- **Blended gross margin: 25%.** Meterline's 20% customer discount and the cost of upstream capacity, routing and support are already netted out; 25 points is the spread left on the contract.
- **Average customer lifetime: 24 months.** Committed capacity gets embedded in production, but 24 months is deliberately conservative versus a 2%/month churn assumption (50-month average life).

That gives **$2,000 × 25% = $500 gross profit per month**, **$6,000 in year one** and **$12,000 lifetime gross profit (LTV)**. At an LTV/CAC target of 3×, Meterline can pay up to **$4,000** to acquire a customer and still be profitable; at 6× it can pay $2,000.

## CAC for each channel in the GTM plan

Funnel assumptions used below: **20%** of completed reports show ≥$1,000/month savings ("qualified reports"); **15%** of qualified reports book a Meterline call (**3% of all reports**); **25%** of calls close (**0.75% of all reports become paying customers**).

| Channel | Cost basis | Implied CAC |
| --- | --- | ---: |
| Founder-led content + communities (Show HN, Reddit, X, LinkedIn, 25 DMs/week) | 30 hours/month × $40/hour opportunity cost + $100 tooling = **$1,300/month**; 100 completed reports → 0.75 customers | **$1,730** |
| Referral partners (fractional CFOs, cloud-cost consultants, dev shops) | 10% of first-year gross profit = $600 per customer + ~$100 admin/tracking | **~$700** |
| Paid search / LinkedIn (later test, not in the no-budget launch) | $8 CPC; 8% visit→report, 0.75% report→customer → 1,000 clicks = 80 reports = 0.6 customers; **$8,000 spend** | **~$13,300** |

Founder-led is the primary channel: **LTV/CAC = $12,000 / $1,730 ≈ 6.9×**, payback **≈ 3.5 months**. Referral partners are even better and should be layered in from week 3; the $600 fee is 5% of LTV. Paid search is **underwater** at these conversion rates (CAC above LTV) and stays off until landing-page conversion doubles or close rates improve.

## Conversion rates needed for profitability

Organic acquisition stays healthy as long as CAC ≤ $4,000 (3× LTV). At **$1,300/month** spend and 100 completed reports/month, break-even on that CAC target needs only **0.325 customers/month**, or **0.33% of all reports** converting to paying customers. The baseline **0.75%** (20% × 15% × 25%) is **2.3× that floor**. Even if the close rate halves to 12.5%, CAC becomes ~$3,460 and LTV/CAC is still 3.5×. The funnel breaks if report→call falls below ~5% of qualified reports while close rates stay at 25%; then CAC rises toward $5,200 and paid acquisition is out of the question.

## What would have to be true for $1M ARR in 18 months

At $2,000/month ACV, **$1M ARR = 42 paying customers** ($1,008,000/year). At the baseline 0.75% report→customer rate, 42 customers require:

- **5,600 completed reports** cumulative (about **311/month** for 18 months, ~10/day);
- **1,120 qualified reports** → **168 booked calls** → **42 closes**.

For that to happen: (1) the 0.75% funnel holds, or referrals make up the gap; (2) average contract stays ≥$2,000/month — at $1,000/month ACV you need 84 customers and 11,200 reports, which founder-led channels alone will not deliver; (3) Meterline reaches ~300 completed reports/month by month 6–9, roughly 3,000 targeted visitors/month at a 10% completion rate, with blended CAC ≤$4,000; (4) gross margin stays ≥25% and monthly churn ≤2%, preserving the 24-month LTV; and (5) the growth loop works — ≥20% of reports create public links, and Meterline's renewal channel contributes qualified reports by month 6. If conversion is half the plan (0.375%), the same 5,600 reports yield 21 customers and ~$500k ARR; the fix is higher ACV, partner distribution or better call-booking, not simply more traffic.
