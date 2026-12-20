import type { ReactNode } from "react";
import clsx from "clsx";
import { TriangleAlert } from "lucide-react";
import { PRICING_CHECKED_DATE, getModel } from "@/lib/catalog/models";
import {
  MODEL_CLASS_LABELS,
  PROVIDER_LABELS,
  QUALITY_REQUIREMENT_LABELS,
  QUALITY_TIER_LABELS,
  TASK_TYPE_LABELS,
  type QualityTier,
} from "@/lib/catalog/types";
import {
  LEVER_IDS,
  LEVER_LABELS,
  type LeverId,
  type LineResult,
  type ReportResult,
} from "@/lib/engine/types";
import {
  formatCompact,
  formatPerRequest,
  formatPercent,
  formatUsd,
  formatUsdHeadline,
} from "@/lib/format";
import { LeverChart } from "./lever-chart";

const LEVER_SHORT_LABELS: Record<LeverId, string> = {
  downgrade: "Downgrade",
  caching: "Caching",
  batch: "Batch",
  routing: "Routing",
  "committed-capacity": "Committed capacity",
};

const TIER_BADGE: Record<QualityTier, string> = {
  frontier: "bg-brand-soft text-brand-dark",
  mid: "bg-paper-2 text-ink",
  small: "bg-amber-soft text-amber",
};

const ZERO_THRESHOLD = 0.005;

interface ResultsViewProps {
  result: ReportResult;
  /** Rendered right after the headline cards (share link, lead capture, CTA). */
  afterHeadline?: ReactNode;
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-line bg-paper/70 px-4 py-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="num mt-0.5 text-lg font-semibold tracking-[-0.02em]">
        {value}
      </dd>
      <dd className="mt-0.5 text-xs text-muted">{sub}</dd>
    </div>
  );
}

function LineBreakdown({ line, index }: { line: LineResult; index: number }) {
  const titleId = `result-line-${index}-title`;
  const saving = line.monthlySavings;
  const isZero = Math.abs(saving) < ZERO_THRESHOLD;
  const isNegative = saving < 0;
  const routedModel = line.routedModelId ? getModel(line.routedModelId) : null;
  const input = line.input;

  const activeLevers = LEVER_IDS.filter(
    (id) => Math.abs(line.leverSavings[id]) >= ZERO_THRESHOLD,
  );

  return (
    <article
      aria-labelledby={titleId}
      className="rounded-2xl border border-line bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="num rounded-full bg-ink px-2.5 py-0.5 text-xs font-semibold text-white">
          Line {index + 1}
        </span>
        <h4 id={titleId} className="text-base font-semibold tracking-[-0.01em]">
          {TASK_TYPE_LABELS[input.taskType]}
        </h4>
        <span className="rounded-full border border-line px-2.5 py-0.5 text-xs text-muted">
          Quality bar: {QUALITY_REQUIREMENT_LABELS[input.qualityRequirement]}
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-lg font-semibold leading-snug tracking-[-0.02em] text-ink">
            {line.currentModelName}
            <span className="mx-2 text-muted" aria-hidden="true">
              →
            </span>
            <span className="sr-only"> replaced by </span>
            <span className="text-brand-dark">{line.recommendedModelName}</span>
          </p>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
            {line.reason}
          </p>
        </div>
        <div
          className={clsx(
            "shrink-0 rounded-xl px-4 py-3 text-left sm:text-right",
            isZero
              ? "bg-paper-2 text-ink"
              : isNegative
                ? "bg-danger-soft text-danger"
                : "bg-brand-soft text-brand-dark",
          )}
        >
          <p className="num text-lg font-semibold leading-none tracking-[-0.02em]">
            {isZero
              ? "No monthly change"
              : isNegative
                ? `+${formatUsd(Math.abs(saving))}/mo`
                : `Saves ${formatUsd(saving)}/mo`}
          </p>
          <p className="num mt-1.5 text-xs opacity-80">
            {isNegative
              ? `${formatUsd(Math.abs(line.annualSavings))} more per year`
              : `${formatUsd(line.annualSavings)} per year`}
            {!isZero ? ` · ${formatPercent(line.savingsRate)}` : ""}
          </p>
        </div>
      </div>

      {line.qualityMismatch ? (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber/25 bg-amber-soft px-3.5 py-3 text-xs leading-relaxed text-amber">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Your current model is rated below the quality bar you set for this
            task. The recommendation upgrades it to the cheapest qualifying
            model, so modelled costs rise. We won’t pretend that is a saving.
          </span>
        </p>
      ) : null}

      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        <Stat
          label="Current cost"
          value={`${formatUsd(line.currentMonthlyCost)}/mo`}
          sub={`${line.currentModelName}, list price`}
        />
        <Stat
          label="Optimised cost"
          value={`${formatUsd(line.optimizedMonthlyCost)}/mo`}
          sub={`${line.recommendedModelName} + four levers`}
        />
        <Stat
          label="Saving rate"
          value={formatPercent(line.savingsRate)}
          sub={`${formatUsd(line.monthlySavings)}/mo · ${formatUsd(line.annualSavings)}/yr`}
        />
      </dl>

      <p className="mt-3 text-xs leading-relaxed text-muted">
        <span className="font-medium text-ink/80">Inputs:</span>{" "}
        {formatCompact(input.requestsPerMonth)} requests/mo ·{" "}
        {formatCompact(input.inputTokensPerRequest)} input /{" "}
        {formatCompact(input.outputTokensPerRequest)} output tokens per request ·{" "}
        {formatPercent(input.repeatedPrefixShare)} repeated prefix ·{" "}
        {formatPercent(input.batchEligibleShare)} batch-eligible
        {routedModel
          ? ` · routing sends 30% of easy requests to ${routedModel.name} (${PROVIDER_LABELS[routedModel.provider]})`
          : ""}
        .
      </p>

      <ul
        className="mt-4 flex flex-wrap gap-2"
        aria-label={`Lever contributions for line ${index + 1}`}
      >
        {activeLevers.length === 0 ? (
          <li className="rounded-full bg-paper-2 px-3 py-1 text-xs text-muted">
            No lever savings on this line
          </li>
        ) : (
          activeLevers.map((id) => {
            const value = line.leverSavings[id];
            const negative = value < 0;
            return (
              <li
                key={id}
                title={LEVER_LABELS[id]}
                className={clsx(
                  "num rounded-full px-3 py-1 text-xs font-medium",
                  negative
                    ? "bg-danger-soft text-danger"
                    : "bg-brand-soft text-brand-dark",
                )}
              >
                {LEVER_SHORT_LABELS[id]}{" "}
                <span className="font-semibold">
                  {negative ? "+" : "−"}
                  {formatUsd(Math.abs(value))}
                </span>
              </li>
            );
          })
        )}
      </ul>

      <div className="mt-5">
        <h5 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
          Top 3 qualifying models for this line
        </h5>
        <div className="mt-2 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
            <caption className="sr-only">
              Top three qualifying models for line {index + 1}, ranked by
              standard monthly cost at list price before levers.
            </caption>
            <thead className="bg-paper text-xs uppercase tracking-[0.08em] text-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Model
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Quality tier
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  List price
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Trade-off
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {line.topOptions.map((option) => (
                <tr key={option.modelId} className="align-top">
                  <th scope="row" className="px-4 py-3 font-normal">
                    <span className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                      {option.name}
                      {option.isRecommended ? (
                        <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                          Recommended
                        </span>
                      ) : null}
                      {option.isCurrent ? (
                        <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber">
                          Current
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {PROVIDER_LABELS[option.provider]} ·{" "}
                      {MODEL_CLASS_LABELS[option.modelClass]}
                    </span>
                  </th>
                  <td className="px-4 py-3">
                    <span
                      className={clsx(
                        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium",
                        TIER_BADGE[option.qualityTier],
                      )}
                    >
                      {QUALITY_TIER_LABELS[option.qualityTier]}
                    </span>
                  </td>
                  <td className="num whitespace-nowrap px-4 py-3">
                    <span className="font-semibold">
                      {formatUsd(option.monthlyCost)}
                    </span>
                    <span className="text-muted">/mo</span>
                    <span className="block text-xs text-muted">
                      {formatPerRequest(option.costPerRequest)}/req
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs leading-relaxed text-muted">
                    {option.tradeoff}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </article>
  );
}

export function ResultsView({ result, afterHeadline }: ResultsViewProps) {
  const { totals, assumptions, lines } = result;
  const isNegative = totals.monthlySavings < 0;

  return (
    <div className="space-y-6">
      {/* Headline numbers */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-line bg-white p-5 sm:p-6">
          <p className="text-sm text-muted">Current monthly spend</p>
          <p className="num mt-2 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
            {formatUsdHeadline(totals.currentMonthlyCost)}
            <span className="text-base font-normal text-muted">/mo</span>
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            Today’s bill at standard list prices, before any levers.
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-5 sm:p-6">
          <p className="text-sm text-muted">Optimised monthly spend</p>
          <p className="num mt-2 text-3xl font-semibold tracking-[-0.03em] text-brand-dark sm:text-4xl">
            {formatUsdHeadline(totals.optimizedMonthlyCost)}
            <span className="text-base font-normal text-muted">/mo</span>
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            After all five levers, including Meterline’s flat 20%
            committed-capacity discount.
          </p>
        </div>
        <div className="relative overflow-hidden rounded-2xl bg-ink p-5 text-white sm:p-6">
          <div className="bg-grid-dark absolute inset-0" aria-hidden="true" />
          <div className="relative">
            <p className="text-sm text-mint">
              {isNegative ? "Annual cost increase" : "Annual savings"}
            </p>
            <p className="num mt-2 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              {formatUsd(totals.annualSavings, { decimals: 0 })}
              <span className="text-base font-normal text-white/50">/yr</span>
            </p>
            <p className="num mt-1.5 text-xs text-white/65">
              {formatUsd(totals.monthlySavings)}/mo ·{" "}
              {formatPercent(totals.savingsRate)} of current spend
            </p>
          </div>
        </div>
      </div>

      {afterHeadline}

      {/* Lever chart */}
      <LeverChart
        leverTotals={result.leverTotals}
        currentMonthlyCost={totals.currentMonthlyCost}
      />

      {/* Per-line breakdown */}
      <section aria-labelledby="breakdown-heading" className="space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <h3
            id="breakdown-heading"
            className="text-xl font-semibold tracking-[-0.02em] sm:text-2xl"
          >
            Per-line breakdown
          </h3>
          <p className="text-xs text-muted">
            {lines.length} {lines.length === 1 ? "line" : "lines"} · ranked
            against {`"`}the cheapest model that meets your quality bar{`"`}
          </p>
        </div>
        <div className="space-y-4">
          {lines.map((line, index) => (
            <LineBreakdown key={line.lineId} line={line} index={index} />
          ))}
        </div>
      </section>

      {/* Assumptions */}
      <details className="group rounded-2xl border border-line bg-white p-5 open:pb-6 sm:p-6">
        <summary className="flex list-none flex-wrap items-center justify-between gap-3 rounded-lg [&::-webkit-details-marker]:hidden">
          <span>
            <span className="block text-base font-semibold tracking-[-0.01em]">
              Assumptions &amp; method
            </span>
            <span className="mt-0.5 block text-xs text-muted">
              Engine v{result.engineVersion} · prices checked{" "}
              {PRICING_CHECKED_DATE} · deterministic math
            </span>
          </span>
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-line text-muted transition-transform group-open:rotate-45"
          >
            +
          </span>
        </summary>
        <div className="mt-5 grid gap-6 text-sm leading-relaxed sm:grid-cols-2">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
              Lever order and why
            </h4>
            <ol className="mt-2 space-y-2 text-sm text-ink/85">
              <li>
                <span className="font-semibold">1. Model downgrade</span> — pick
                the cheapest model whose quality tier meets your bar for the
                task. Caching or batching a model you are about to replace is
                not a real saving.
              </li>
              <li>
                <span className="font-semibold">2. Prompt caching</span> — price
                the repeated prefix share at the recommended model’s published
                cache-read rate.
              </li>
              <li>
                <span className="font-semibold">3. Batch pricing</span> — price
                the batch-eligible share at the provider’s batch rates on top of
                caching, where a batch discount exists.
              </li>
              <li>
                <span className="font-semibold">4. Smart routing</span> — move{" "}
                {formatPercent(assumptions.routingEasyShare)} of requests to the
                cheapest small model on top of caching and batch; the rest stay
                on the downgraded model.
              </li>
              <li>
                <span className="font-semibold">
                  5. Meterline committed capacity
                </span>{" "}
                — apply a flat{" "}
                {formatPercent(assumptions.committedCapacityDiscount)} discount
                to the list-price bill that remains.
              </li>
            </ol>
          </div>
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
              Key assumptions and limits
            </h4>
            <ul className="mt-2 list-disc space-y-2 pl-4 text-sm text-ink/85">
              <li>
                <span className="font-semibold">Routing split:</span>{" "}
                {formatPercent(assumptions.routingEasyShare)} of requests are
                assumed easy enough for a small model on lines that are not
                “must stay frontier”. It is a conservative mid-point of commonly
                reported router shares, and routing is switched off entirely for
                frontier-only lines.
              </li>
              <li>{assumptions.cacheWrites}</li>
              <li>{assumptions.batchRules}</li>
              <li>
                Prices are standard, short-context USD list prices per 1M
                tokens, read from official provider pages on{" "}
                {PRICING_CHECKED_DATE}. Long-context premiums, priority tiers,
                retries, regional uplifts and negotiated discounts are not
                modelled.
              </li>
              <li>
                A “small” routing target is any model in the smallest class that
                is strictly cheaper after caching and batch, even if it is not
                rated for the line’s full task.
              </li>
            </ul>
          </div>
        </div>
      </details>
    </div>
  );
}
