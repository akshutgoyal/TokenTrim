import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import { LeadForm } from "@/components/analyze/lead-form";
import { formatUsd } from "@/lib/format";
import type { StoredReport } from "@/lib/server/storage";

/**
 * Footer of a public report: the growth loop back to the analyzer and, when
 * the saving is large enough that Meterline would help, a call request form.
 */
export function PublicReportFooter({
  report,
}: {
  report: StoredReport;
}) {
  const { results } = report;
  const savings = results.totals.monthlySavings;
  const showMeterline = savings >= 1000;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-line bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
              Run your own numbers
            </p>
            <h3 className="mt-2 text-xl font-semibold tracking-[-0.02em]">
              What should your LLM bill be?
            </h3>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">
              Describe your workload in plain English or type the numbers in.
              Free, no login, and the math runs in your browser.
            </p>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted">
              {[
                "Sourced list prices",
                "Five levers in order",
                "Shareable report link",
              ].map((item) => (
                <li key={item} className="flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <Link
            href="/analyze"
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
          >
            Analyze my LLM bill
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {showMeterline ? (
        <section
          aria-labelledby="public-meterline-heading"
          className="relative overflow-hidden rounded-2xl bg-ink p-6 text-white sm:p-8"
        >
          <div className="bg-grid-dark absolute inset-0" aria-hidden="true" />
          <div className="relative grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-mint">
                Meterline · for bills this size
              </p>
              <h3
                id="public-meterline-heading"
                className="mt-3 text-2xl font-semibold tracking-[-0.03em] sm:text-3xl"
              >
                Saving {formatUsd(savings, { decimals: 0 })}/mo? Meterline can
                capture more of it.
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-white/70">
                The optimised figure already includes Meterline’s flat 20%
                committed-capacity discount —{" "}
                <span className="font-semibold text-mint">
                  {formatUsd(results.leverTotals["committed-capacity"])}/mo
                </span>{" "}
                on this workload. At this scale, Meterline’s team will walk
                through this report and show how committed capacity and the
                routing gateway fit your stack.
              </p>
              <p className="mt-5 text-xs text-white/50">
                One reply within one business day. This report link is included
                so the conversation starts from the numbers.
              </p>
            </div>
            <LeadForm
              intent="meterline-call"
              reportSlug={report.slug}
              className="text-ink shadow-2xl shadow-black/20"
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}
