"use client";

import { useState, type FormEvent } from "react";
import { CircleAlert, LoaderCircle, Sparkles, WandSparkles } from "lucide-react";
import { useWorkloadStore } from "@/lib/store/workload-store";
import { useHydrated } from "@/lib/use-hydrated";
import { MAX_INTAKE_CHARS } from "@/lib/schema/workload";
import { intakeResultSchema } from "@/lib/schema/intake";
import {
  errorCodeFromBody,
  errorMessageFromBody,
  type IntakeResponseBody,
} from "@/lib/api";
import { Button, buttonClass } from "@/components/ui/button";

const EXAMPLE_DESCRIPTION =
  "We run a support bot on GPT-6.3 Astra, about 40k chats a month, with a long shared system prompt. Every night a batch job on GPT-6 Luna tags 200k support tickets.";

/** Reasons that mean the AI path is unavailable; the manual form takes over. */
const FALLBACK_HINTS: Record<string, string> = {
  ai_disabled:
    "Plain-English intake is switched off on this deployment. Enter your numbers in the manual form below — every calculation still works.",
  ai_unavailable:
    "Plain-English intake isn’t configured on this deployment (no LLM key). Use the manual form below — every calculation still works without AI.",
  budget_exhausted:
    "Today’s AI intake budget is used up, so the AI is off until tomorrow (UTC). Use the manual form below — the cost engine never needs AI.",
  rate_limited:
    "You’ve hit the intake rate limit for now. Wait a few minutes and try again, or use the manual form below.",
  invalid_ai_output:
    "The AI returned data that didn’t pass our schema checks, so we didn’t use it. Your description is saved — try again or enter the numbers manually below.",
  no_workload_found:
    "We couldn’t find an LLM workload in that description. Add the model, rough request volume or task — or enter it manually below.",
  ai_timeout:
    "The AI intake timed out. Your description is saved — try again or enter the numbers manually below.",
  ai_error:
    "The AI intake service didn’t respond correctly. Your description is saved — try again or enter the numbers manually below.",
};

export function IntakePanel() {
  const hydrated = useHydrated();
  const description = useWorkloadStore((s) => s.description);
  const intakeStatus = useWorkloadStore((s) => s.intakeStatus);
  const intakeError = useWorkloadStore((s) => s.intakeError);
  const intakeMeta = useWorkloadStore((s) => s.intakeMeta);
  const lines = useWorkloadStore((s) => s.lines);
  const setDescription = useWorkloadStore((s) => s.setDescription);
  const setIntakeLoading = useWorkloadStore((s) => s.setIntakeLoading);
  const setIntakeError = useWorkloadStore((s) => s.setIntakeError);
  const applyIntakeResult = useWorkloadStore((s) => s.applyIntakeResult);

  const [localError, setLocalError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const loading = intakeStatus === "loading";
  const trimmed = description.trim();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);

    if (trimmed.length < 10) {
      setLocalError("Add a little more detail — at least 10 characters.");
      return;
    }
    if (trimmed.length > MAX_INTAKE_CHARS) {
      setLocalError(`Keep the description under ${MAX_INTAKE_CHARS} characters.`);
      return;
    }

    setIntakeLoading();
    try {
      const response = await fetch("/api/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: trimmed }),
        signal: AbortSignal.timeout(35_000),
      });
      const body: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        setErrorCode(errorCodeFromBody(body));
        setIntakeError(
          errorMessageFromBody(body, "The intake request failed. Please try again."),
        );
        return;
      }

      const parsed = intakeResultSchema.safeParse(body);
      if (!parsed.success) {
        setErrorCode("invalid_ai_output");
        setIntakeError("The AI response didn’t match our schema, so we didn’t use it.");
        return;
      }

      setErrorCode(null);
      const typed = body as IntakeResponseBody;
      applyIntakeResult(parsed.data.lines, {
        summary: parsed.data.summary,
        model: typed.meta?.model,
      });

      requestAnimationFrame(() => {
        const target = document.getElementById("manual-form");
        target?.scrollIntoView({ block: "start" });
        target?.focus({ preventScroll: true });
      });
    } catch (error) {
      const timedOut =
        error instanceof DOMException &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      setErrorCode(timedOut ? "ai_timeout" : "ai_error");
      setIntakeError(
        timedOut
          ? "The request timed out before the AI answered."
          : "We couldn’t reach the intake service.",
      );
    }
  }

  const fallbackHint = errorCode
    ? FALLBACK_HINTS[errorCode] ?? FALLBACK_HINTS.ai_error
    : null;

  return (
    <section aria-labelledby="intake-heading" className="scroll-mt-24">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border border-line bg-white p-5 shadow-[0_1px_0_0_rgba(11,31,23,0.04)] sm:p-7"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Plain-English intake
            </p>
            <h2
              id="intake-heading"
              className="mt-3 text-2xl font-semibold tracking-[-0.03em]"
            >
              Describe your workload in your own words.
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              One paragraph is enough: which model you use, roughly how many
              requests, and what the task is. We’ll turn it into structured
              lines for you to check and edit — nothing is priced until you
              press Calculate.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDescription(EXAMPLE_DESCRIPTION);
              setLocalError(null);
            }}
            className={buttonClass("secondary", "sm", "shrink-0")}
          >
            <WandSparkles className="h-4 w-4" aria-hidden="true" />
            Use an example
          </button>
        </div>

        <div className="mt-6">
          <div className="flex items-baseline justify-between gap-3">
            <label
              htmlFor="intake-description"
              className="text-sm font-medium text-ink"
            >
              Your workload
            </label>
            <span className="num text-xs text-muted" aria-hidden="true">
              {description.length}/{MAX_INTAKE_CHARS}
            </span>
          </div>
          <textarea
            id="intake-description"
            name="description"
            rows={4}
            maxLength={MAX_INTAKE_CHARS}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="e.g. Customer support bot on GPT-6.3 Astra, ~40k chats a month, long system prompt. Nightly ticket tagging job on GPT-6 Luna for 200k tickets."
            aria-invalid={localError ? true : undefined}
            aria-describedby={
              localError ? "intake-description-error intake-privacy" : "intake-privacy"
            }
            className="mt-1.5 w-full resize-y rounded-xl border border-line bg-paper/60 px-3.5 py-3 text-[15px] leading-relaxed text-ink placeholder:text-muted/60 transition-colors focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20 aria-[invalid=true]:border-danger"
          />
          {localError ? (
            <p
              id="intake-description-error"
              role="alert"
              className="mt-1.5 text-xs font-medium text-danger"
            >
              {localError}
            </p>
          ) : null}
          <p id="intake-privacy" className="mt-2 text-xs leading-relaxed text-muted">
            Only this text is sent to our LLM provider when you press Extract.
            Don’t paste customer data or secrets. The manual form below always
            works, even with AI switched off.
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button type="submit" disabled={loading || !hydrated} className="sm:w-auto">
            {loading ? (
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            {loading
              ? "Reading your workload…"
              : hydrated
                ? "Extract workload"
                : "Loading intake…"}
          </Button>
          <p className="text-xs text-muted" aria-live="polite">
            {loading
              ? "One LLM call, usually under 10 seconds."
              : "Uses one small LLM call; you review every field before any math runs."}
          </p>
        </div>

        {intakeError ? (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-danger/25 bg-danger-soft p-4"
          >
            <div className="flex items-start gap-3">
              <CircleAlert
                className="mt-0.5 h-5 w-5 shrink-0 text-danger"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">
                  Couldn’t extract your workload automatically
                </p>
                <p className="mt-1 text-sm leading-relaxed text-ink/80">
                  {intakeError} {fallbackHint ?? FALLBACK_HINTS.ai_error}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href="#manual-form" className={buttonClass("secondary", "sm")}>
                    Go to the manual form
                  </a>
                  {!loading ? (
                    <button
                      type="submit"
                      className={buttonClass("ghost", "sm", "border border-ink/10")}
                    >
                      Try again
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {intakeStatus === "success" && intakeMeta ? (
          <div
            role="status"
            className="mt-5 flex flex-col gap-2 rounded-xl border border-brand/20 bg-brand-soft/70 p-4 text-sm sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-ink">
              <span className="font-semibold">Extracted {lines.length} line{lines.length === 1 ? "" : "s"}.</span>{" "}
              Review the fields below — edit any value marked{" "}
              <span className="font-semibold">Inferred</span> to confirm it.
            </p>
            <a
              href="#manual-form"
              className="shrink-0 text-sm font-semibold text-brand underline underline-offset-4 hover:text-brand-dark"
            >
              Jump to the form
            </a>
          </div>
        ) : null}
      </form>
    </section>
  );
}
