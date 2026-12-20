import clsx from "clsx";
import { LEVER_IDS, LEVER_LABELS, type LeverId } from "@/lib/engine/types";
import { formatUsd } from "@/lib/format";

interface LeverChartProps {
  leverTotals: Record<LeverId, number>;
  currentMonthlyCost: number;
}

const ZERO_THRESHOLD = 0.005;

/**
 * Horizontal bar chart of each lever's marginal contribution. Bars are
 * decorative; every figure is printed as text so the chart is readable by
 * screen readers and when copied into a screenshot.
 */
export function LeverChart({ leverTotals, currentMonthlyCost }: LeverChartProps) {
  const savings = LEVER_IDS.map((id) => leverTotals[id] ?? 0);
  const steps = LEVER_IDS.map((id, index) => {
    const saving = savings[index];
    const savedSoFar = savings
      .slice(0, index + 1)
      .reduce((sum, value) => sum + value, 0);
    return {
      id,
      step: index + 1,
      label: LEVER_LABELS[id],
      saving,
      billAfter: currentMonthlyCost - savedSoFar,
    };
  });

  const maxAbs = Math.max(
    ...steps.map((step) => Math.abs(step.saving)),
    Number.EPSILON,
  );
  const hasAnySaving = steps.some(
    (step) => Math.abs(step.saving) >= ZERO_THRESHOLD,
  );

  return (
    <figure className="rounded-2xl border border-line bg-white p-5 sm:p-6">
      <figcaption>
        <h3 className="text-lg font-semibold tracking-[-0.02em]">
          Where the savings come from
        </h3>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
          Each lever is applied in order to the bill left over by the previous
          step, so the bars add up to your total saving. Amounts are marginal
          monthly savings.
        </p>
      </figcaption>

      {!hasAnySaving ? (
        <p className="mt-6 rounded-xl bg-paper p-4 text-sm text-muted">
          No lever produces a saving on this workload at the prices checked.
          Nothing is invented to fill the chart.
        </p>
      ) : (
        <ol className="mt-6 space-y-5">
          {steps.map((step) => {
            const isZero = Math.abs(step.saving) < ZERO_THRESHOLD;
            const isNegative = step.saving < 0;
            const width = isZero
              ? 0
              : Math.max(2.5, (Math.abs(step.saving) / maxAbs) * 100);
            const amountLabel = isZero
              ? "$0.00"
              : isNegative
                ? `+${formatUsd(Math.abs(step.saving))}`
                : `-${formatUsd(Math.abs(step.saving))}`;
            return (
              <li key={step.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="text-sm font-medium text-ink">
                    <span className="num mr-2 text-xs font-semibold text-brand">
                      Step {step.step}
                    </span>
                    {step.label}
                  </p>
                  <p
                    className={clsx(
                      "num text-sm font-semibold",
                      isZero
                        ? "text-muted"
                        : isNegative
                          ? "text-danger"
                          : "text-brand-dark",
                    )}
                  >
                    {amountLabel}
                    <span className="font-normal text-muted">/mo</span>
                    <span className="sr-only">
                      {isZero
                        ? " saving"
                        : isNegative
                          ? " added cost"
                          : " saved"}
                    </span>
                  </p>
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <div
                    className="h-3.5 min-w-0 flex-1 overflow-hidden rounded-full bg-paper-2"
                    aria-hidden="true"
                  >
                    <div
                      className={clsx(
                        "h-full rounded-full",
                        isNegative ? "bg-danger/75" : "bg-brand",
                      )}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                  <span className="num w-[9.5rem] shrink-0 text-right text-xs text-muted">
                    Bill after:{" "}
                    <span className="font-medium text-ink">
                      {formatUsd(step.billAfter)}
                    </span>
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </figure>
  );
}
