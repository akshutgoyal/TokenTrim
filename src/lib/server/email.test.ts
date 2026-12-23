import { describe, expect, it, vi } from "vitest";
import { analyzeWorkload } from "../engine/analyze";
import type { ServerConfig } from "./config";
import {
  buildLeadEmail,
  escapeHtml,
  sendEmailWithResend,
} from "./email";

function config(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    intakeProvider: "openai",
    openaiApiKey: "",
    openaiBaseUrl: "https://api.openai.com/v1",
    intakeModel: "gpt-6-luna",
    bedrockRegion: "ap-south-1",
    bedrockEndpointUrl: "",
    llmEnabled: false,
    llmDailyBudgetUsd: 5,
    supabaseUrl: "",
    supabaseServiceRoleKey: "",
    databaseUrl: "",
    upstashUrl: "",
    upstashToken: "",
    resendApiKey: "re_key",
    emailFrom: "TokenTrim <reports@tokentrim.test>",
    leadNotifyEmail: "",
    siteUrl: "https://tokentrim.test",
    ipHashSalt: "salt",
    nodeEnv: "test",
    ...overrides,
  };
}

const TOTALS = analyzeWorkload({
  lines: [
    {
      id: "line-1",
      provider: "openai",
      modelId: "gpt-6.3-astra",
      requestsPerMonth: 40_000,
      inputTokensPerRequest: 1_500,
      outputTokensPerRequest: 400,
      taskType: "chat",
      qualityRequirement: "good-enough",
      repeatedPrefixShare: 0.6,
      batchEligibleShare: 0.2,
    },
  ],
}).totals;

describe("transactional lead email", () => {
  it("escapes HTML special characters", () => {
    expect(escapeHtml(`<a href="x" & 'y'>`)).toBe(
      "&lt;a href=&quot;x&quot; &amp; &#39;y&#39;&gt;",
    );
  });

  it("builds intent-specific subjects, report link, summary table and plain text", () => {
    const report = buildLeadEmail({
      intent: "report",
      siteUrl: "https://tokentrim.test/",
      reportPath: "/r/AbCdEf1234",
      totals: TOTALS,
    });
    expect(report.subject).toBe("Your TokenTrim LLM savings report");
    expect(report.html).toContain("https://tokentrim.test/r/AbCdEf1234");
    expect(report.html).toContain("Open your report");
    expect(report.html).toContain("Current spend");
    expect(report.html).toContain("Annual saving");
    expect(report.html).not.toContain("https://tokentrim.test//r/");
    expect(report.text).toContain("https://tokentrim.test/r/AbCdEf1234");
    expect(report.text).toContain("Monthly saving:");
    expect(report.text).toContain("Annual saving:");

    const call = buildLeadEmail({
      intent: "meterline-call",
      siteUrl: "https://tokentrim.test",
      reportPath: "/r/AbCdEf1234",
      totals: TOTALS,
    });
    expect(call.subject).toContain("Meterline call request");
    expect(call.text).toContain("within one business day");

    const drop = buildLeadEmail({
      intent: "price-drop",
      siteUrl: "https://tokentrim.test",
      reportPath: null,
      totals: null,
    });
    expect(drop.subject).toContain("price-drop");
    expect(drop.html).toContain("https://tokentrim.test/analyze");
    expect(drop.text).not.toContain("Current spend");
    expect(drop.html).not.toContain("Open your report");
  });

  it("escapes a hostile site URL in links", () => {
    const message = buildLeadEmail({
      intent: "report",
      siteUrl: `https://evil.test/" onmouseover="x`,
      reportPath: "/r/AbCdEf1234",
      totals: null,
    });
    expect(message.html).not.toContain(`" onmouseover="x`);
    expect(message.html).toContain("&quot;");
  });
});

describe("Resend sender", () => {
  it("returns a structured failure when the API key is missing", async () => {
    const fetchMock = vi.fn();
    const result = await sendEmailWithResend(
      { subject: "s", html: "h", text: "t" },
      "a@example.com",
      config({ resendApiKey: "" }),
      fetchMock as unknown as typeof fetch,
    );
    expect(result).toEqual({ sent: false, error: "resend_not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts the message to Resend and reports the provider id", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ id: "email_1" }), { status: 200 }),
    );
    const result = await sendEmailWithResend(
      { subject: "s", html: "h", text: "t" },
      "a@example.com",
      config({ leadNotifyEmail: "founder@tokentrim.test" }),
      fetchMock as unknown as typeof fetch,
    );
    expect(result).toEqual({ sent: true, id: "email_1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer re_key",
    );
    expect(JSON.parse(String(init.body))).toMatchObject({
      to: ["a@example.com"],
      bcc: ["founder@tokentrim.test"],
    });
  });

  it("never throws on HTTP errors or network failures", async () => {
    const httpError = await sendEmailWithResend(
      { subject: "s", html: "h", text: "t" },
      "a@example.com",
      config(),
      vi.fn(async () => new Response("nope", { status: 500 })) as unknown as typeof fetch,
    );
    expect(httpError).toEqual({ sent: false, error: "resend_http_500" });

    const networkError = await sendEmailWithResend(
      { subject: "s", html: "h", text: "t" },
      "a@example.com",
      config(),
      vi.fn(async () => {
        throw new Error("offline");
      }) as unknown as typeof fetch,
    );
    expect(networkError).toEqual({ sent: false, error: "resend_network" });
  });
});
