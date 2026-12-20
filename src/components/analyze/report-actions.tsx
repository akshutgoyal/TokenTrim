"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  Copy,
  Link2,
  LoaderCircle,
} from "lucide-react";
import { LEVER_IDS, type ReportResult } from "@/lib/engine/types";
import {
  errorMessageFromBody,
  type CreateReportResponse,
} from "@/lib/api";
import { formatPercent, formatUsd } from "@/lib/format";
import { useWorkloadStore } from "@/lib/store/workload-store";
import { Button } from "@/components/ui/button";
import { LeadForm } from "./lead-form";

type ReportTier = "high" | "mid" | "low";

function classifyReport(result: ReportResult): {
  tier: ReportTier;
  alreadyEfficient: boolean;
} {
  const savings = result.totals.monthlySavings;
  const nonCapacitySavings = LEVER_IDS.filter(
    (id) => id !== "committed-capacity",
  ).reduce((sum, id) => sum + result.leverTotals[id], 0);
  const alreadyEfficient = nonCapacitySavings < 1;
  if (savings >= 1000) return { tier: "high", alreadyEfficient };
  if (savings < 50 || alreadyEfficient) return { tier: "low", alreadyEfficient };
  return { tier: "mid", alreadyEfficient };
}

function ShareCard({
  result,
  ensureReportSlug,
}: {
  result: ReportResult;
  ensureReportSlug: () => Promise<string>;
}) {
  const slug = useWorkloadStore((s) => s.reportSlug);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  // slug is null until the store rehydrates on the client, so window is only
  // touched in a branch that never renders on the server.
  const url =
    slug && typeof window !== "undefined"
      ? `${window.location.origin}/r/${slug}`
      : slug
        ? `/r/${slug}`
        : "";

  async function handleCreate() {
    setError(null);
    setCreating(true);
    try {
      await ensureReportSlug();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "We couldn’t create the public link. Please try again.",
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleCopy() {
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopyError(true);
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }

  return (
    <div className="flex h-full flex-col rounded-2xl border border-line bg-white p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
          <Link2 className="h-4 w-4" aria-hidden="true" />
        </span>
        <h3 className="text-base font-semibold tracking-[-0.01em]">
          Share this report
        </h3>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Creates a public page with its own preview card showing your savings
        figure. Your email, company and role are never part of it — only the
        workload, models and results.
      </p>

      {slug ? (
        <div className="mt-4">
          <label htmlFor="share-url" className="text-xs font-medium text-muted">
            Public report link
          </label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <input
              ref={inputRef}
              id="share-url"
              type="text"
              readOnly
              value={url}
              onFocus={(event) => event.target.select()}
              className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-paper px-3.5 font-mono text-xs text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
            <Button variant="secondary" onClick={handleCopy} className="shrink-0">
              {copied ? (
                <Check className="h-4 w-4 text-brand" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <a
              href={`/r/${slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-brand underline underline-offset-4 hover:text-brand-dark"
            >
              Open public report
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <span aria-live="polite" className="text-muted">
              {copied ? "Link copied to clipboard." : ""}
              {copyError
                ? "Clipboard is blocked here — the link is selected, press Ctrl/Cmd+C."
                : ""}
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <Button variant="secondary" onClick={handleCreate} disabled={creating}>
            {creating ? (
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Link2 className="h-4 w-4" aria-hidden="true" />
            )}
            {creating ? "Creating link…" : "Create public link"}
          </Button>
          {error ? (
            <p
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-xs leading-relaxed text-danger"
            >
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
          ) : null}
        </div>
      )}

      <p className="mt-auto pt-4 text-xs leading-relaxed text-muted">
        Saved for {result.lines.length}{" "}
        {result.lines.length === 1 ? "line" : "lines"} · engine v
        {result.engineVersion}. Anyone with the link can see the models,
        volumes and savings.
      </p>
    </div>
  );
}

export function ReportActions({ result }: { result: ReportResult }) {
  const reportSlug = useWorkloadStore((s) => s.reportSlug);
  const setReportSlug = useWorkloadStore((s) => s.setReportSlug);
  const { tier, alreadyEfficient } = classifyReport(result);
  const { totals } = result;

  const ensureReportSlug = useCallback(async (): Promise<string> => {
    if (reportSlug) return reportSlug;
    const response = await fetch("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workload: { lines: result.lines.map((line) => line.input) },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(
        errorMessageFromBody(
          body,
          "We couldn’t save the report right now. Please try again shortly.",
        ),
      );
    }
    const parsed = body as CreateReportResponse;
    setReportSlug(parsed.slug);
    return parsed.slug;
  }, [reportSlug, result, setReportSlug]);

  if (tier === "high") {
    return (
      <div className="space-y-4">
        <section
          aria-labelledby="meterline-cta-heading"
          className="relative overflow-hidden rounded-2xl bg-ink p-6 text-white sm:p-8"
        >
          <div className="bg-grid-dark absolute inset-0" aria-hidden="true" />
          <div className="relative grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-mint">
                Meterline · for bills this size
              </p>
              <h3
                id="meterline-cta-heading"
                className="mt-3 text-2xl font-semibold tracking-[-0.03em] text-white sm:text-3xl"
              >
                Saving {formatUsd(totals.monthlySavings, { decimals: 0 })}/mo?
                Meterline can capture more of it.
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-white/70">
                The optimised figure already includes Meterline’s flat 20%
                committed-capacity discount —{" "}
                <span className="font-semibold text-mint">
                  {formatUsd(result.leverTotals["committed-capacity"])}/mo
                </span>{" "}
                on this workload. At this scale, Meterline’s team will walk
                through your report and show how committed capacity and the
                routing gateway fit your stack.
              </p>
              <ul className="mt-5 space-y-2 text-sm text-white/80">
                {[
                  "20% off list prices through committed-use capacity",
                  "A routing gateway that sends each request to the cheapest capable model",
                  "A walkthrough of this exact report — no generic deck",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-mint"
                      aria-hidden="true"
                    />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-xs text-white/50">
                One reply within one business day. Your report link is included
                so the conversation starts from your numbers.
              </p>
            </div>
            <LeadForm
              intent="meterline-call"
              ensureReportSlug={ensureReportSlug}
              className="text-ink shadow-2xl shadow-black/20"
            />
          </div>
        </section>
        <ShareCard result={result} ensureReportSlug={ensureReportSlug} />
      </div>
    );
  }

  if (tier === "low") {
    const savings = totals.monthlySavings;
    const isNegative = savings < 0;
    const isNearZero = Math.abs(savings) < 0.5;
    return (
      <div className="space-y-4">
        <section
          aria-labelledby="honest-heading"
          className="rounded-2xl border border-brand/25 bg-brand-soft/60 p-5 sm:p-6"
        >
          <h3
            id="honest-heading"
            className="text-xl font-semibold tracking-[-0.02em]"
          >
            {isNegative
              ? "No honest savings to claim on this workload."
              : "Your stack is already lean."}
          </h3>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink/80">
            {isNegative ? (
              <>
                The cheapest models that meet the quality bar you set cost{" "}
                {formatUsd(Math.abs(savings))}/mo more than you pay today, so we
                won’t invent a saving. Either the quality bar is stricter than
                your current model, or you are already getting a price we can’t
                beat at list.
              </>
            ) : alreadyEfficient && savings >= 50 ? (
              <>
                Every line is already on the cheapest qualifying model with the
                caching, batch and routing levers we can see. The remaining{" "}
                {formatUsd(savings)}/mo ({formatPercent(totals.savingsRate)}) is
                Meterline’s 20% committed-capacity discount — real, but not a
                list-price cut, so we’re not going to dress it up as one.
              </>
            ) : (
              <>
                Our model finds only{" "}
                {isNearZero ? "practically no" : formatUsd(savings)}
                {isNearZero ? " savings" : "/mo"} (
                {formatPercent(totals.savingsRate)}) here — below the
                $50/month bar where a saving is worth acting on. We won’t pad
                the number. The levers above already count everything we can
                see, so the best next move is a provider price drop — we’ll
                watch for you.
              </>
            )}
          </p>
        </section>
        <div className="grid gap-4 lg:grid-cols-2">
          <LeadForm intent="price-drop" ensureReportSlug={ensureReportSlug} />
          <ShareCard result={result} ensureReportSlug={ensureReportSlug} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <LeadForm intent="report" ensureReportSlug={ensureReportSlug} />
        <ShareCard result={result} ensureReportSlug={ensureReportSlug} />
      </div>
      <p
        className={clsx(
          "rounded-xl border border-line bg-white px-4 py-3 text-xs leading-relaxed text-muted",
        )}
      >
        Expecting this workload to grow past{" "}
        <span className="font-medium text-ink">$1,000/month</span> in savings?
        That is the scale where Meterline’s committed capacity and routing
        gateway make a visible difference to the bill.
      </p>
    </div>
  );
}
