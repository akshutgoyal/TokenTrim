"use client";

import { useId, useState, type FormEvent } from "react";
import { CircleCheck, LoaderCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/form";
import {
  SPEND_BANDS,
  errorMessageFromBody,
  type CreateLeadResponse,
  type LeadIntent,
  type SpendBand,
} from "@/lib/api";

const COPY: Record<
  LeadIntent,
  { heading: string; body: string; submit: string; success: string }
> = {
  report: {
    heading: "Email me this report",
    body: "We’ll send a copy with your report link so you can forward it to your team. No newsletter, no spam.",
    submit: "Send my report",
    success: "Report saved — check your inbox for the link.",
  },
  "meterline-call": {
    heading: "Book a call with Meterline",
    body: "We’ll email your report link and reply within one business day to set up a 20-minute call.",
    submit: "Book a call with Meterline",
    success: "Request received — we’ll reply within one business day.",
  },
  "price-drop": {
    heading: "Tell me when prices drop for my stack",
    body: "We’ll re-run this workload when list prices change and only email you if a cheaper option appears.",
    submit: "Notify me of price drops",
    success: "You’re on the price-drop list. We’ll only email if a cheaper option appears.",
  },
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface LeadFormProps {
  intent: LeadIntent;
  /** Report slug already known (public report page). */
  reportSlug?: string | null;
  /** Creates or returns the report slug before submitting (analyzer page). */
  ensureReportSlug?: () => Promise<string>;
  className?: string;
}

export function LeadForm({
  intent,
  reportSlug,
  ensureReportSlug,
  className,
}: LeadFormProps) {
  const uid = useId();
  const copy = COPY[intent];

  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [spendBand, setSpendBand] = useState<SpendBand | "">("");
  const [website, setWebsite] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{
    emailSent: boolean;
    reportPath: string | null;
    email: string;
  } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setEmailError(null);

    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail) || trimmedEmail.length > 254) {
      setEmailError("Enter a valid email address, like you@company.com.");
      return;
    }

    setSubmitting(true);
    try {
      let slug = reportSlug ?? null;
      if (!slug && ensureReportSlug) {
        slug = await ensureReportSlug();
      }

      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmedEmail,
          company: company.trim() || undefined,
          role: role.trim() || undefined,
          spendBand: spendBand || undefined,
          intent,
          reportSlug: slug ?? undefined,
          website,
        }),
        signal: AbortSignal.timeout(25_000),
      });
      const body: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        setFormError(
          errorMessageFromBody(
            body,
            "We couldn’t save your details right now. Please try again.",
          ),
        );
        return;
      }

      const parsed = body as CreateLeadResponse;
      setDone({
        emailSent: Boolean(parsed.emailSent),
        reportPath: parsed.reportPath ?? null,
        email: trimmedEmail,
      });
    } catch (error) {
      if (error instanceof Error && error.message && !(error instanceof TypeError)) {
        setFormError(error.message);
      } else {
        setFormError("Network error — check your connection and try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div
        role="status"
        className={`rounded-2xl border border-brand/25 bg-brand-soft/70 p-5 sm:p-6 ${className ?? ""}`}
      >
        <div className="flex items-start gap-3">
          <CircleCheck
            className="mt-0.5 h-5 w-5 shrink-0 text-brand"
            aria-hidden="true"
          />
          <div className="min-w-0 text-sm leading-relaxed text-ink">
            <p className="text-base font-semibold tracking-[-0.01em]">
              {copy.success}
            </p>
            <p className="mt-1 text-ink/80">
              {done.emailSent
                ? `We sent the confirmation to ${done.email}.`
                : `Your details are saved for ${done.email}. Email delivery isn’t configured on this deployment, so no confirmation was sent.`}
            </p>
            {done.reportPath ? (
              <p className="mt-3">
                <a
                  href={done.reportPath}
                  className="font-semibold text-brand underline underline-offset-4 hover:text-brand-dark"
                >
                  Open your public report link
                </a>
              </p>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className={`rounded-2xl border border-line bg-white p-5 sm:p-6 ${className ?? ""}`}
    >
      <h3 className="text-lg font-semibold tracking-[-0.02em]">{copy.heading}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">{copy.body}</p>

      <div className="mt-5 flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <TextField
              id={`${uid}-email`}
              label="Work email"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              maxLength={254}
              required
              placeholder="you@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              error={emailError ?? undefined}
            />
          </div>
          <Button
            type="submit"
            disabled={submitting}
            className="h-11 shrink-0 sm:mt-[26px]"
          >
            {submitting ? (
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            {submitting ? "Sending…" : copy.submit}
          </Button>
        </div>

        <details
          className="rounded-xl border border-line bg-paper/60 px-4 py-3"
          open={intent === "meterline-call"}
        >
          <summary className="rounded-md text-sm font-medium text-ink marker:text-muted">
            Add company, role and spend band{" "}
            <span className="font-normal text-muted">(optional)</span>
          </summary>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <TextField
              id={`${uid}-company`}
              label="Company"
              name="company"
              autoComplete="organization"
              maxLength={120}
              placeholder="Acme Inc."
              optional
              value={company}
              onChange={(event) => setCompany(event.target.value)}
            />
            <TextField
              id={`${uid}-role`}
              label="Role"
              name="role"
              autoComplete="organization-title"
              maxLength={120}
              placeholder="Head of Engineering"
              optional
              value={role}
              onChange={(event) => setRole(event.target.value)}
            />
            <SelectField
              id={`${uid}-spend`}
              label="Monthly LLM spend"
              name="spendBand"
              optional
              value={spendBand}
              onChange={(event) =>
                setSpendBand(event.target.value as SpendBand | "")
              }
            >
              <option value="">Select a band</option>
              {SPEND_BANDS.map((band) => (
                <option key={band} value={band}>
                  {band}
                </option>
              ))}
            </SelectField>
          </div>
        </details>

        {/* Honeypot: hidden from people and assistive tech; bots tend to fill it. */}
        <div className="sr-only" aria-hidden="true">
          <label htmlFor={`${uid}-website`}>Website</label>
          <input
            id={`${uid}-website`}
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </div>

        {formError ? (
          <p
            role="alert"
            className="rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-sm text-danger"
          >
            {formError}
          </p>
        ) : null}

        <p className="text-xs leading-relaxed text-muted">
          We store your email and optional details to send this report and
          follow up about your request. No newsletter, no selling your data.
        </p>
      </div>
    </form>
  );
}
