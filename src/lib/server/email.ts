import type { LeadIntent } from "../api";
import type { ReportTotals } from "../engine/types";
import { formatPercent, formatUsd } from "../format";
import { getConfig, type ServerConfig } from "./config";

export interface LeadEmailInput {
  intent: LeadIntent;
  siteUrl: string;
  /** e.g. "/r/abc123XYZ0" or null when no report was saved. */
  reportPath: string | null;
  totals: ReportTotals | null;
}

export interface EmailMessage {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function reportUrl(input: LeadEmailInput): string | null {
  if (!input.reportPath) return null;
  return `${input.siteUrl.replace(/\/+$/, "")}${input.reportPath}`;
}

function summaryText(totals: ReportTotals): string {
  return [
    `Current spend: ${formatUsd(totals.currentMonthlyCost)}/mo`,
    `Optimised spend: ${formatUsd(totals.optimizedMonthlyCost)}/mo`,
    `Monthly saving: ${formatUsd(totals.monthlySavings)} (${formatPercent(totals.savingsRate)})`,
    `Annual saving: ${formatUsd(totals.annualSavings, { decimals: 0 })}`,
  ].join("\n");
}

function summaryRowsHtml(totals: ReportTotals): string {
  const rows: Array<[string, string]> = [
    ["Current spend", `${formatUsd(totals.currentMonthlyCost)}/mo`],
    ["Optimised spend", `${formatUsd(totals.optimizedMonthlyCost)}/mo`],
    [
      "Monthly saving",
      `${formatUsd(totals.monthlySavings)} (${formatPercent(totals.savingsRate)})`,
    ],
    ["Annual saving", formatUsd(totals.annualSavings, { decimals: 0 })],
  ];
  return rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 0;color:#4c6258;font-size:14px;">${escapeHtml(label)}</td><td style="padding:6px 0;color:#0b1f17;font-size:14px;font-weight:600;text-align:right;">${escapeHtml(value)}</td></tr>`,
    )
    .join("");
}

/**
 * Build the transactional email for a lead. Pure function so the copy and the
 * report link can be unit tested without Resend.
 */
export function buildLeadEmail(input: LeadEmailInput): EmailMessage {
  const link = reportUrl(input);
  const hasTotals = input.totals !== null;

  const intro: Record<LeadIntent, { subject: string; lead: string; body: string }> = {
    report: {
      subject: "Your TokenTrim LLM savings report",
      lead: "Here is the report you asked us to email.",
      body: "Forward it to whoever owns the API bill — the link below is public and contains no personal details.",
    },
    "meterline-call": {
      subject: "Thanks — we received your Meterline call request",
      lead: "Thanks for asking Meterline to walk through your workload.",
      body: "We’ll reply within one business day to set up a 20-minute call. Your report link is below so the conversation starts from your numbers.",
    },
    "price-drop": {
      subject: "You’re on the TokenTrim price-drop list",
      lead: "You’re on the price-drop list for this workload.",
      body: "We’ll re-run it when LLM list prices change and only email you if a cheaper option appears for your stack.",
    },
  };
  const copy = intro[input.intent];

  const summaryBlockHtml = hasTotals
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border-top:1px solid #d6ddd0;border-bottom:1px solid #d6ddd0;">${summaryRowsHtml(input.totals as ReportTotals)}</table>`
    : "";
  const buttonHtml = link
    ? `<a href="${escapeHtml(link)}" style="display:inline-block;background:#0e7a5f;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;border-radius:999px;">Open your report</a>
       <p style="margin:14px 0 0;font-size:12px;color:#4c6258;word-break:break-all;">${escapeHtml(link)}</p>`
    : `<p style="margin:0;font-size:14px;"><a href="${escapeHtml(`${input.siteUrl.replace(/\/+$/, "")}/analyze`)}" style="color:#0e7a5f;">Run your report on TokenTrim</a></p>`;

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f6f7f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#0b1f17;">
    <div style="max-width:560px;margin:0 auto;padding:28px 20px;">
      <div style="background:#0b1f17;color:#ffffff;border-radius:16px 16px 0 0;padding:20px 24px;font-size:18px;font-weight:700;letter-spacing:-0.02em;">
        Token<span style="color:#8cf0c7;">Trim</span>
      </div>
      <div style="background:#ffffff;border:1px solid #d6ddd0;border-top:0;border-radius:0 0 16px 16px;padding:24px;">
        <p style="margin:0 0 10px;font-size:16px;font-weight:600;">${escapeHtml(copy.lead)}</p>
        <p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:#3b4f45;">${escapeHtml(copy.body)}</p>
        ${summaryBlockHtml}
        ${buttonHtml}
      </div>
      <p style="margin:16px 4px 0;font-size:12px;line-height:1.6;color:#6b7f74;">
        You received this email because you entered it on TokenTrim. If that wasn’t you, ignore this message and we won’t email again.
        Prices are list-price estimates, not an invoice.
      </p>
    </div>
  </body>
</html>`;

  const textLines = [
    copy.lead,
    "",
    copy.body,
    ...(hasTotals ? ["", summaryText(input.totals as ReportTotals)] : []),
    ...(link ? ["", `Open your report: ${link}`] : []),
    "",
    "You received this because you entered your email on TokenTrim. If that wasn’t you, ignore this message.",
  ];

  return {
    subject: copy.subject,
    html,
    text: textLines.join("\n"),
  };
}

export type SendEmailResult =
  | { sent: true; id: string | null }
  | { sent: false; error: string };

/**
 * Send a transactional email through Resend's HTTPS API. Failures are returned
 * (never thrown) so a stored lead is not lost just because email is down.
 */
export async function sendEmailWithResend(
  message: EmailMessage,
  to: string,
  config: ServerConfig = getConfig(),
  fetchImpl: typeof fetch = fetch,
): Promise<SendEmailResult> {
  if (!config.resendApiKey) {
    return { sent: false, error: "resend_not_configured" };
  }
  try {
    const response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.emailFrom,
        to: [to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(config.leadNotifyEmail ? { bcc: [config.leadNotifyEmail] } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(`[tokentrim] Resend responded with HTTP ${response.status}`);
      return { sent: false, error: `resend_http_${response.status}` };
    }
    const payload = (await response.json().catch(() => null)) as {
      id?: unknown;
    } | null;
    return {
      sent: true,
      id: payload && typeof payload.id === "string" ? payload.id : null,
    };
  } catch (error) {
    console.error("[tokentrim] Resend request failed", error);
    return { sent: false, error: "resend_network" };
  }
}
