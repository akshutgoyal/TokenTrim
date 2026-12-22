import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeWorkload } from "@/lib/engine/analyze";
import type { Workload, WorkloadLine } from "@/lib/engine/types";
import { PRICING_CHECKED_DATE } from "@/lib/catalog/models";
import { getMemoryRedisValue, resetMemoryRedis } from "@/lib/server/redis";
import {
  getMemoryLeads,
  getStorage,
  resetMemoryStorage,
} from "@/lib/server/storage";
import { POST } from "./route";

const REPORT_SLUG = "AbCdEf1234";

const WORKLOAD: Workload = {
  lines: [
    {
      id: "line-1",
      provider: "openai",
      modelId: "gpt-6.3-astra",
      requestsPerMonth: 80_000,
      inputTokensPerRequest: 2_500,
      outputTokensPerRequest: 600,
      taskType: "chat",
      qualityRequirement: "good-enough",
      repeatedPrefixShare: 0.7,
      batchEligibleShare: 0.2,
    } satisfies WorkloadLine,
  ],
};

function postLead(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost:3000/api/leads", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.30",
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

function stubResend(response: Response | Error) {
  const mock = vi.fn<typeof fetch>(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

async function seedReport() {
  await getStorage().createReport({
    slug: REPORT_SLUG,
    workload: WORKLOAD,
    results: analyzeWorkload(WORKLOAD),
    catalogCheckedAt: PRICING_CHECKED_DATE,
  });
}

beforeEach(async () => {
  resetMemoryRedis();
  resetMemoryStorage();
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubEnv("EMAIL_FROM", "TokenTrim <reports@tokentrim.test>");
  vi.stubEnv("LEAD_NOTIFY_EMAIL", "");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://tokentrim.test");
  vi.stubEnv("IP_HASH_SALT", "test-salt");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  vi.stubEnv("KV_REST_API_URL", "");
  vi.stubEnv("KV_REST_API_TOKEN", "");
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("SUPABASE_DB_URL", "");
  await seedReport();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetMemoryRedis();
  resetMemoryStorage();
});

describe("POST /api/leads — capture, storage and transactional email", () => {
  it("stores the lead, sends the report email with the savings summary, and returns the report path", async () => {
    const fetchMock = stubResend(
      new Response(JSON.stringify({ id: "email_123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const response = await postLead({
      email: "  Buyer@Example.com ",
      company: " Acme Inc ",
      role: "Head of Engineering",
      spendBand: "$2,000–$10,000/mo",
      intent: "report",
      reportSlug: REPORT_SLUG,
      website: "",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      emailSent: true,
      reportPath: `/r/${REPORT_SLUG}`,
    });

    const leads = getMemoryLeads();
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({
      email: "buyer@example.com",
      company: "Acme Inc",
      role: "Head of Engineering",
      spendBand: "$2,000–$10,000/mo",
      intent: "report",
      reportSlug: REPORT_SLUG,
    });
    // Only a salted hash of the IP is stored, never the address itself.
    expect(leads[0]!.ipHash).toMatch(/^[a-f0-9]{24}$/);
    expect(leads[0]!.ipHash).not.toContain("203.0.113.30");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_test_key");
    const sent = JSON.parse(String(init?.body)) as {
      from: string;
      to: string[];
      subject: string;
      html: string;
      text: string;
      bcc?: string[];
    };
    expect(sent.from).toBe("TokenTrim <reports@tokentrim.test>");
    expect(sent.to).toEqual(["buyer@example.com"]);
    expect(sent.subject).toBe("Your TokenTrim LLM savings report");
    expect(sent.html).toContain(`https://tokentrim.test/r/${REPORT_SLUG}`);
    expect(sent.html).toContain("Current spend");
    expect(sent.html).toContain("Monthly saving");
    expect(sent.text).toContain(`https://tokentrim.test/r/${REPORT_SLUG}`);
    expect(sent.text).toContain("Annual saving");
    expect(sent.bcc).toBeUndefined();
  });

  it("adds the optional notification address as BCC and omits summary when there is no report", async () => {
    vi.stubEnv("LEAD_NOTIFY_EMAIL", "founder@tokentrim.test");
    const fetchMock = stubResend(
      new Response(JSON.stringify({ id: "email_456" }), { status: 200 }),
    );
    const response = await postLead({
      email: "lean@example.com",
      intent: "price-drop",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      emailSent: true,
      reportPath: null,
    });
    const sent = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body)) as {
      bcc?: string[];
      html: string;
      text: string;
      subject: string;
    };
    expect(sent.bcc).toEqual(["founder@tokentrim.test"]);
    expect(sent.subject).toContain("price-drop list");
    expect(sent.html).toContain("https://tokentrim.test/analyze");
    expect(sent.text).not.toContain("Current spend");
    expect(getMemoryLeads()[0]).toMatchObject({
      email: "lean@example.com",
      intent: "price-drop",
      reportSlug: null,
      company: null,
      role: null,
      spendBand: null,
    });
  });

  it("keeps the lead when Resend is not configured, returns an error status, or is unreachable", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const noKeyFetch = stubResend(new Response("{}", { status: 200 }));
    const noKey = await postLead({
      email: "a@example.com",
      intent: "report",
      reportSlug: REPORT_SLUG,
    });
    expect(noKey.status).toBe(200);
    expect(await noKey.json()).toMatchObject({
      ok: true,
      emailSent: false,
      reportPath: `/r/${REPORT_SLUG}`,
    });
    expect(noKeyFetch).not.toHaveBeenCalled();

    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    stubResend(new Response("provider down", { status: 503 }));
    const httpError = await postLead({
      email: "b@example.com",
      intent: "meterline-call",
    });
    expect(httpError.status).toBe(200);
    expect((await httpError.json()).emailSent).toBe(false);

    stubResend(new Error("network down"));
    const networkError = await postLead({
      email: "c@example.com",
      intent: "meterline-call",
    });
    expect(networkError.status).toBe(200);
    expect((await networkError.json()).emailSent).toBe(false);

    expect(getMemoryLeads().map((lead) => lead.email)).toEqual([
      "a@example.com",
      "b@example.com",
      "c@example.com",
    ]);
  });

  it("swallows honeypot submissions without storing or emailing", async () => {
    const fetchMock = stubResend(new Response("{}", { status: 200 }));
    const response = await postLead({
      email: "bot@example.com",
      intent: "report",
      reportSlug: REPORT_SLUG,
      website: "https://spam.example",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      emailSent: false,
      reportPath: null,
    });
    expect(getMemoryLeads()).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/leads — validation, report checks and abuse limits", () => {
  it("rejects invalid emails, intents, spend bands and overlarge fields", async () => {
    const fetchMock = stubResend(new Response("{}", { status: 200 }));
    const badBodies: unknown[] = [
      { email: "not-an-email", intent: "report" },
      { email: "a@example.com" },
      { email: "a@example.com", intent: "spam-everyone" },
      { email: "a@example.com", intent: "report", spendBand: "£1" },
      { email: "a@example.com", intent: "report", company: "x".repeat(121) },
      { email: "a@example.com", intent: "report", role: "x".repeat(121) },
      { email: `${"x".repeat(250)}@example.com`, intent: "report" },
      { email: "a@example.com", intent: "report", reportSlug: "../../etc" },
    ];
    for (const body of badBodies) {
      const response = await postLead(body);
      expect(response.status, JSON.stringify(body)).toBe(400);
    }
    const wrongType = await postLead({ email: "a@example.com", intent: "report" }, {
      "content-type": "text/plain",
    });
    expect(wrongType.status).toBe(400);
    const oversized = await postLead({
      email: "a@example.com",
      intent: "report",
      website: "x".repeat(9_000),
    });
    expect(oversized.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getMemoryLeads()).toHaveLength(0);
  });

  it("rejects leads that reference a report slug that does not exist", async () => {
    const fetchMock = stubResend(new Response("{}", { status: 200 }));
    const response = await postLead({
      email: "a@example.com",
      intent: "report",
      reportSlug: "missing123",
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe("invalid_report");
    expect(getMemoryLeads()).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rate limits lead submissions at 5 per 10 minutes per IP", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    for (let i = 0; i < 5; i += 1) {
      const response = await postLead({
        email: `lead${i}@example.com`,
        intent: "report",
      });
      expect(response.status).toBe(200);
    }
    const blocked = await postLead({
      email: "lead5@example.com",
      intent: "report",
    });
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe("rate_limited");
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(getMemoryLeads()).toHaveLength(5);

    const otherIp = await postLead(
      { email: "lead@example.com", intent: "report" },
      { "x-forwarded-for": "203.0.113.31" },
    );
    expect(otherIp.status).toBe(200);
  });

  it("returns 503 storage_unavailable in production without Supabase and stores nothing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const fetchMock = stubResend(new Response("{}", { status: 200 }));
    const response = await postLead({
      email: "a@example.com",
      intent: "price-drop",
    });
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("storage_unavailable");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getMemoryRedisValue("lead-sentinel")).toBeNull();
  });

  it("returns 503 rate_limit_unavailable in production without shared Redis even when Supabase REST is configured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-key");
    const fetchMock = stubResend(new Response("{}", { status: 200 }));
    const response = await postLead({
      email: "a@example.com",
      intent: "price-drop",
    });
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("rate_limit_unavailable");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getMemoryLeads()).toHaveLength(0);
  });
});
