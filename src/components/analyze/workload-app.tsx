"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw, Scissors } from "lucide-react";
import { useWorkloadStore } from "@/lib/store/workload-store";
import { formatUsdHeadline } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { IntakePanel } from "./intake-panel";
import { WorkloadEditor } from "./workload-editor";
import { ResultsView } from "./results-view";
import { ReportActions } from "./report-actions";

export function WorkloadApp() {
  const hydrated = useHydrated();
  const result = useWorkloadStore((s) => s.result);
  const resultStale = useWorkloadStore((s) => s.resultStale);
  const calculatedAt = useWorkloadStore((s) => s.calculatedAt);
  const formError = useWorkloadStore((s) => s.formError);
  const calculate = useWorkloadStore((s) => s.calculate);
  const reset = useWorkloadStore((s) => s.reset);

  const reportRef = useRef<HTMLDivElement>(null);
  const [focusToken, setFocusToken] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (focusToken === 0) return;
    const node = reportRef.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "start" });
  }, [focusToken]);

  function handleCalculate() {
    const outcome = calculate();
    if (outcome.ok) {
      setFocusToken((n) => n + 1);
      return;
    }
    // Move keyboard focus to the first invalid control once React has painted.
    requestAnimationFrame(() => {
      const firstInvalid = document.querySelector<HTMLElement>(
        '#manual-form [aria-invalid="true"]',
      );
      firstInvalid?.focus({ preventScroll: false });
    });
  }

  const showFreshResult = Boolean(result && !resultStale);
  const showStale = Boolean(result && resultStale);

  const headline = (() => {
    if (!result) return "";
    const savings = result.totals.monthlySavings;
    if (savings >= 50) return `Save ${formatUsdHeadline(savings)}/mo.`;
    if (savings < 0) return "Your quality bar costs more than you pay today.";
    return "Your stack is already close to the floor.";
  })();

  return (
    <div className="space-y-12">
      <IntakePanel />

      <WorkloadEditor />

      {/* Action bar */}
      <div className="rounded-2xl border border-line bg-white p-5 sm:p-6">
        {formError ? (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger"
          >
            {formError}
          </p>
        ) : null}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-base font-semibold tracking-[-0.01em]">
              Ready to see the math?
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Runs instantly in your browser against prices checked 20 Dec
              2026. Nothing leaves this page until you create a link or submit
              the lead form.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {confirmReset ? (
              <div className="flex flex-wrap items-center gap-2 rounded-full border border-line bg-paper px-3 py-1.5 text-xs">
                <span className="font-medium">Reset everything?</span>
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    setConfirmReset(false);
                  }}
                  className="rounded-full bg-danger px-3 py-1 font-semibold text-white hover:bg-danger/90"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-full px-3 py-1 font-medium text-muted hover:bg-white"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="rounded-full px-3 py-2 text-sm font-medium text-muted underline-offset-4 hover:text-ink hover:underline"
              >
                Start over
              </button>
            )}
            <Button size="lg" onClick={handleCalculate} disabled={!hydrated}>
              <Scissors className="h-4 w-4" aria-hidden="true" />
              {hydrated ? "Calculate my savings" : "Restoring your draft…"}
            </Button>
          </div>
        </div>
      </div>

      {showStale ? (
        <div
          role="status"
          className="flex flex-col gap-4 rounded-2xl border border-amber/30 bg-amber-soft p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
        >
          <div>
            <p className="text-base font-semibold text-ink">
              Your inputs changed since this report was calculated.
            </p>
            <p className="mt-1 text-sm text-ink/75">
              Recalculate to refresh the numbers, the share link and the
              recommendation.
            </p>
          </div>
          <Button variant="dark" onClick={handleCalculate} className="shrink-0">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Recalculate
          </Button>
        </div>
      ) : null}

      {showFreshResult && result ? (
        <div
          id="report"
          ref={reportRef}
          tabIndex={-1}
          aria-label="Your savings report"
          className="scroll-mt-24 focus:outline-none"
        >
          <div className="mb-6 max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
              Your report
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
              {headline}
            </h2>
            <p className="mt-2 text-sm text-muted">
              {calculatedAt
                ? `Calculated ${new Date(calculatedAt).toLocaleString("en-US", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })} in your browser`
                : "Calculated in your browser"}{" "}
              · engine v{result.engineVersion}
            </p>
          </div>
          <ResultsView
            result={result}
            afterHeadline={<ReportActions result={result} />}
          />
        </div>
      ) : null}
    </div>
  );
}

/** Rehydrate the persisted draft after mount to avoid SSR mismatches. */
function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    let active = true;
    const mark = () => {
      if (active) setHydrated(true);
    };
    const unsubscribe = useWorkloadStore.persist.onFinishHydration(mark);
    void Promise.resolve(useWorkloadStore.persist.rehydrate())
      .then(mark)
      .catch(mark);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  return hydrated;
}
