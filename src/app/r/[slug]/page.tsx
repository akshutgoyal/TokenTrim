import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock } from "lucide-react";
import { ResultsView } from "@/components/analyze/results-view";
import { PublicReportFooter } from "@/components/report/public-footer";
import { formatPercent, formatUsd, formatUsdHeadline } from "@/lib/format";
import { PRICING_CHECKED_DATE } from "@/lib/catalog/models";
import { loadStoredReport } from "@/lib/server/reports";
import type { StoredReport } from "@/lib/server/storage";

// Reports are created at runtime and read straight from storage.
export const dynamic = "force-dynamic";

interface ReportPageProps {
  params: Promise<{ slug: string }>;
}

function reportHeadline(report: StoredReport): string {
  const { monthlySavings } = report.results.totals;
  if (monthlySavings < 0) {
    return `Cheapest qualifying stack costs ${formatUsd(Math.abs(monthlySavings))}/mo more.`;
  }
  if (Math.abs(monthlySavings) < 0.5) {
    return "This LLM stack is already close to the floor.";
  }
  return `Save ${formatUsdHeadline(monthlySavings)}/mo on this LLM workload.`;
}

function reportDescription(report: StoredReport): string {
  const { totals, lines } = report.results;
  return `${lines.length} workload ${lines.length === 1 ? "line" : "lines"} · ${formatUsd(totals.currentMonthlyCost)}/mo today → ${formatUsd(totals.optimizedMonthlyCost)}/mo optimised (${formatPercent(totals.savingsRate)}). Sourced prices, deterministic engine v${report.results.engineVersion}.`;
}

export async function generateMetadata({
  params,
}: ReportPageProps): Promise<Metadata> {
  const { slug } = await params;
  const report = await loadStoredReport(slug);
  if (!report) {
    return {
      title: "Report not found",
      description: "This TokenTrim report link doesn’t exist or has expired.",
      robots: { index: false, follow: false },
    };
  }
  const title = reportHeadline(report).replace(/\.$/, "");
  const description = reportDescription(report);
  const path = `/r/${report.slug}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "article",
      title: `${title} · TokenTrim`,
      description,
      url: path,
      siteName: "TokenTrim",
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} · TokenTrim`,
      description,
    },
  };
}

export default async function ReportPage({ params }: ReportPageProps) {
  const { slug } = await params;
  const report = await loadStoredReport(slug);
  if (!report) notFound();

  const { results } = report;
  const { totals } = results;
  const created = new Date(report.createdAt);

  return (
    <>
      <section className="border-b border-line bg-white">
        <div className="bg-grid-light">
          <div className="container-page py-10 sm:py-12">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
              Shared TokenTrim report
            </p>
            <h1 className="mt-3 max-w-4xl text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
              {reportHeadline(report)}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
              <span className="num">
                <span className="font-medium text-ink">
                  {formatUsd(totals.currentMonthlyCost)}/mo
                </span>{" "}
                today →{" "}
                <span className="font-medium text-brand-dark">
                  {formatUsd(totals.optimizedMonthlyCost)}/mo
                </span>{" "}
                optimised
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Created{" "}
                {Number.isNaN(created.getTime())
                  ? "recently"
                  : created.toLocaleDateString("en-US", { dateStyle: "medium" })}
              </span>
            </div>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">
              This is a read-only snapshot of a workload modelled with the
              TokenTrim cost engine at list prices checked{" "}
              {report.catalogCheckedAt || PRICING_CHECKED_DATE}. It contains
              only the workload, model choices and results — no names, emails
              or company details.
            </p>
          </div>
        </div>
      </section>

      <div className="container-page py-10 sm:py-12">
        <ResultsView
          result={results}
          afterHeadline={<PublicReportFooter report={report} />}
        />

        <div className="mt-10 flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-muted">
            Prices are published list prices from official provider pages,
            checked {report.catalogCheckedAt || PRICING_CHECKED_DATE}. Estimates
            are not an invoice.
          </p>
          <Link
            href="/analyze"
            className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-brand underline-offset-4 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Run your own report
          </Link>
        </div>
      </div>
    </>
  );
}
