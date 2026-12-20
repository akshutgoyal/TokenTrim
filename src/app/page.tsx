import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgePercent,
  Check,
  Layers,
  Route,
  Scissors,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  Zap,
} from "lucide-react";
import { PROVIDER_LABELS, PROVIDERS } from "@/lib/catalog/types";
import { MODELS } from "@/lib/catalog/models";
import { LEVER_DESCRIPTIONS, LEVER_IDS, LEVER_LABELS } from "@/lib/engine/types";
import { buttonClass } from "@/components/ui/button";
import { formatUsd } from "@/lib/format";

export const metadata: Metadata = {
  title: "TokenTrim — Find out what your LLM bill should be",
  description:
    "Free LLM cost analyzer. Describe your workload in plain English and get a sourced, line-by-line plan to cut your API bill.",
  alternates: { canonical: "/" },
};

const LEVER_ICONS = {
  downgrade: TrendingDown,
  caching: Layers,
  batch: Zap,
  routing: Route,
  "committed-capacity": BadgePercent,
} as const;

const LEVER_WHY: Record<(typeof LEVER_IDS)[number], string> = {
  downgrade:
    "Start by replacing the model, because caching a model you are about to drop is not a real saving.",
  caching:
    "Cache the repeated prefix on the model that will actually serve the traffic, at that provider’s real cache-read price.",
  batch:
    "Batch-eligible requests are then priced at the provider’s batch rate, stacked on top of caching.",
  routing:
    "The easy share moves to the cheapest small model and keeps that model’s cache and batch rates; the rest stays put.",
  "committed-capacity":
    "Meterline’s flat 20% committed-use discount applies last, to whatever list-price spend remains.",
};

const FAQS = [
  {
    q: "Is my data stored?",
    a: "Your workload lives in your browser (localStorage) while you edit it, and nothing is sent anywhere until you ask. A plain-English description is sent to our LLM provider only when you press “Extract workload”. If you create a share link, we store the workload and results — never your email or company. If you submit the lead form, your email and optional company, role and spend band are stored in a separate leads table and used only to send your report and, if relevant, follow up about Meterline.",
  },
  {
    q: "How accurate is this?",
    a: "Every price is read from the provider’s official pricing page on the date shown in the report (currently 20 Dec 2026) and the math is plain deterministic code — no LLM touches the numbers. Treat the result as a defensible estimate: we apply five levers in a fixed order, assume a 30% routing split for non-frontier lines, and amortise cache-write fees to zero. We do not model long-context premiums, retries or negotiated enterprise discounts yet, so reconcile against your real invoice before you budget.",
  },
  {
    q: "Is it really free? What’s the catch?",
    a: "Yes, free and no login. TokenTrim is a lead-generation tool for Meterline, which sells committed-use API capacity at 20% off list and runs a routing gateway. We only pitch Meterline prominently when your modelled savings exceed $1,000/month. Below $50/month we tell you plainly that your stack is already lean and offer price-drop alerts instead.",
  },
  {
    q: "Which models and providers are covered?",
    a: `Six providers and ${MODELS.length} current text models: ${PROVIDERS.map((p) => PROVIDER_LABELS[p]).join(", ")}. Each provider includes its flagship, mid-tier and smallest models, all placed into quality tiers per task type from public benchmarks and provider documentation. DeepSeek’s API currently lists two models, so its Flash model covers the mid and value positions.`,
  },
  {
    q: "I don’t know my token counts. Do I need them?",
    a: "No. Paste a plain-English description — “support bot on GPT-class models, about 40k chats a month, long system prompt, nightly job tagging 200k tickets” — and our intake model extracts structured lines, marks every inferred value, and lets you review and edit before any math runs. If the AI is unavailable, the manual form has every field and works the same way.",
  },
];

const SAMPLE_REPORTS = [
  {
    stage: "Seed-stage B2B SaaS",
    workload: "Support assistant on a frontier model + nightly ticket tagging",
    current: 3480,
    optimized: 1214,
  },
  {
    stage: "Series A fintech",
    workload: "RAG assistant on a mid-tier model, 120k questions a month",
    current: 1640,
    optimized: 612,
  },
  {
    stage: "Two-person dev-tools startup",
    workload: "Code review bot, bursty daytime traffic, no batch",
    current: 420,
    optimized: 77,
  },
];

function ProviderStrip() {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
      {PROVIDERS.map((provider) => (
        <span
          key={provider}
          className="rounded-full border border-line bg-white px-3 py-1 text-xs font-medium text-muted"
        >
          {PROVIDER_LABELS[provider]}
        </span>
      ))}
    </div>
  );
}

function HeroPreview() {
  const rows = [
    { label: "Model downgrade", value: "$1,840", width: 74 },
    { label: "Prompt caching", value: "$214", width: 12 },
    { label: "Batch pricing", value: "$96", width: 6 },
    { label: "Routing", value: "$75", width: 5 },
    { label: "Committed capacity", value: "$41", width: 4 },
  ];
  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="absolute -inset-6 rounded-[2rem] bg-mint/10 blur-2xl"
      />
      <div className="relative rounded-2xl border border-line-dark bg-ink-2/90 p-5 shadow-2xl shadow-black/30 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-mint">
            Example report
          </p>
          <span className="rounded-full border border-line-dark px-2.5 py-1 text-[11px] font-medium text-white/60">
            Illustrative
          </span>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-line-dark bg-ink/60 p-4">
            <p className="text-xs text-white/55">Today</p>
            <p className="num mt-1 text-2xl font-semibold tracking-[-0.03em] text-white">
              $3,480
              <span className="text-sm font-normal text-white/50">/mo</span>
            </p>
          </div>
          <div className="rounded-xl border border-mint/30 bg-mint/10 p-4">
            <p className="text-xs text-mint">Optimised</p>
            <p className="num mt-1 text-2xl font-semibold tracking-[-0.03em] text-white">
              $1,214
              <span className="text-sm font-normal text-white/50">/mo</span>
            </p>
          </div>
        </div>
        <div className="mt-3 rounded-xl border border-line-dark bg-ink/60 p-4">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-xs text-white/55">Annual savings</p>
            <p className="num text-xl font-semibold tracking-[-0.02em] text-mint">
              $27,192
            </p>
          </div>
        </div>
        <ul className="mt-5 space-y-2.5" aria-label="Example lever contributions">
          {rows.map((row) => (
            <li key={row.label} className="grid grid-cols-[1fr_auto] items-center gap-x-3">
              <div className="col-span-2 flex items-center justify-between text-xs">
                <span className="text-white/70">{row.label}</span>
                <span className="num text-white/85">{row.value}/mo</span>
              </div>
              <div className="col-span-2 mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-mint"
                  style={{ width: `${row.width}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-ink text-white">
        <div className="bg-grid-dark absolute inset-0" aria-hidden="true" />
        <div
          className="absolute -right-40 -top-40 h-[32rem] w-[32rem] rounded-full bg-brand/30 blur-3xl"
          aria-hidden="true"
        />
        <div className="container-page relative grid gap-14 pb-20 pt-16 sm:pt-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-12 lg:pb-24 lg:pt-24">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-mint/25 bg-mint/10 px-3 py-1 text-xs font-medium text-mint">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Free LLM cost analyzer · no login
            </p>
            <h1 className="mt-6 max-w-xl text-4xl font-semibold leading-[1.04] tracking-[-0.04em] text-white sm:text-5xl lg:text-[3.9rem]">
              Find out what your LLM bill should be.
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-white/70">
              Describe your workload in plain English. Get a sourced,
              line-by-line plan to cut your LLM bill — free, no login.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/analyze" className={buttonClass("mint", "lg")}>
                Trim my LLM bill
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="#how-it-works"
                className={buttonClass(
                  "ghost",
                  "lg",
                  "border border-white/15 text-white hover:bg-white/10",
                )}
              >
                See how it works
              </Link>
            </div>
            <ul className="mt-8 flex flex-col gap-2 text-sm text-white/65 sm:flex-row sm:flex-wrap sm:gap-x-6">
              {[
                "Deterministic, sourced math",
                "Six providers, 22 models",
                "Shareable report + preview card",
              ].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <Check className="h-4 w-4 shrink-0 text-mint" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <HeroPreview />
        </div>
      </section>

      {/* Provider strip */}
      <section aria-label="Covered providers" className="border-b border-line bg-white">
        <div className="container-page flex flex-col gap-4 py-7 lg:flex-row lg:items-center lg:justify-between">
          <p className="text-sm text-muted">
            Current models, flagship to smallest, priced from official pages.
          </p>
          <ProviderStrip />
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-20 py-20 sm:py-24">
        <div className="container-page">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
              How it works
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              From a paragraph to a defensible savings plan.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted">
              AI is used for exactly one job — turning messy prose into
              structured workload lines. Every price, comparison and dollar of
              savings after that is deterministic code you can audit.
            </p>
          </div>
          <ol className="mt-12 grid gap-5 md:grid-cols-3">
            {[
              {
                step: "01",
                title: "Describe it, or type the numbers",
                body: "Write “support bot on GPT-class models, 40k chats a month, long system prompt, nightly tagging for 200k tickets”. Our intake model fills the form and flags every inferred value for you to review and edit.",
                icon: Sparkles,
              },
              {
                step: "02",
                title: "Five levers, applied in order",
                body: "The engine moves each line to the cheapest model that meets your quality bar, then prices caching, batch, routing and Meterline’s 20% committed capacity on what remains — marginal savings only, no double-counting.",
                icon: Scissors,
              },
              {
                step: "03",
                title: "A report you can share or challenge",
                body: "See headline savings, per-line math, the top three qualifying models and each lever’s contribution. Publish a public link with a dynamic preview card, or ask us to tell you when prices drop.",
                icon: ShieldCheck,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.step}
                  className="rounded-2xl border border-line bg-white p-6 shadow-[0_1px_0_0_rgba(11,31,23,0.04)]"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="num text-sm font-semibold text-muted/70">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="mt-5 text-lg font-semibold tracking-[-0.02em]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    {item.body}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Levers */}
      <section id="levers" className="scroll-mt-20 border-y border-line bg-white py-20 sm:py-24">
        <div className="container-page">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
                The five levers
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                Order matters. So does what you don’t count twice.
              </h2>
            </div>
            <p className="max-w-md text-sm leading-relaxed text-muted">
              Each lever is priced on the bill left over by the one before it.
              The bars in your report always add up to the total saving — a
              caching estimate on a model we just recommended replacing is
              never claimed.
            </p>
          </div>
          <ol className="mt-12 grid gap-4 lg:grid-cols-5">
            {LEVER_IDS.map((id, index) => {
              const Icon = LEVER_ICONS[id];
              return (
                <li
                  key={id}
                  className="flex flex-col rounded-2xl border border-line bg-paper p-5"
                >
                  <div className="flex items-center justify-between">
                    <span className="num text-xs font-semibold text-brand">
                      Step {index + 1}
                    </span>
                    <Icon className="h-5 w-5 text-brand" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold tracking-[-0.01em]">
                    {LEVER_LABELS[id]}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    {LEVER_DESCRIPTIONS[id]}
                  </p>
                  <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-muted">
                    {LEVER_WHY[id]}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Sample reports (clearly labelled illustrative) */}
      <section className="py-20 sm:py-24">
        <div className="container-page">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
                What reports look like
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                Three illustrative workloads.
              </h2>
            </div>
            <p className="max-w-sm text-xs leading-relaxed text-muted">
              Illustrative examples generated by the engine, not customer
              testimonials. Your numbers will differ.
            </p>
          </div>
          <ul className="mt-10 grid gap-5 md:grid-cols-3">
            {SAMPLE_REPORTS.map((sample) => (
              <li
                key={sample.stage}
                className="flex flex-col justify-between rounded-2xl border border-line bg-white p-6"
              >
                <div>
                  <p className="text-xs font-medium text-muted">{sample.stage}</p>
                  <p className="mt-3 text-base font-medium leading-snug tracking-[-0.01em]">
                    {sample.workload}
                  </p>
                </div>
                <div className="mt-6 border-t border-line pt-4">
                  <p className="text-xs text-muted">Modelled monthly saving</p>
                  <p className="num mt-1 text-2xl font-semibold tracking-[-0.03em] text-brand">
                    {formatUsd(sample.current - sample.optimized, { decimals: 0 })}
                    <span className="text-sm font-normal text-muted">
                      {" "}
                      from {formatUsd(sample.current, { decimals: 0 })}/mo
                    </span>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 border-t border-line bg-white py-20 sm:py-24">
        <div className="container-page grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
              FAQ
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              Fair questions, direct answers.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              Still unsure? The report prints every assumption and the price
              date next to the numbers, so you can check our work line by line.
            </p>
          </div>
          <div className="divide-y divide-line rounded-2xl border border-line bg-paper">
            {FAQS.map((faq) => (
              <details key={faq.q} className="group px-5 py-5 sm:px-6">
                <summary className="flex list-none items-center justify-between gap-4 rounded-md text-left text-base font-semibold tracking-[-0.01em] focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
                  <span>{faq.q}</span>
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-white text-muted transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="bg-ink py-16 text-white sm:py-20">
        <div className="container-page flex flex-col items-start gap-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              Your next invoice is already written. Check it first.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-white/65">
              One paragraph is enough. No login, no credit card, no sales call
              unless your savings justify one.
            </p>
          </div>
          <Link href="/analyze" className={buttonClass("mint", "lg", "shrink-0")}>
            Trim my LLM bill
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </>
  );
}
