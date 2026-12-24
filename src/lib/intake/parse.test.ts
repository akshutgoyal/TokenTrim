import { describe, expect, it } from "vitest";
import { MODELS, getModel } from "../catalog/models";
import { PROVIDERS, QUALITY_REQUIREMENTS, TASK_TYPES } from "../catalog/types";
import { INFERABLE_FIELDS, MAX_INTAKE_LINES } from "../schema/intake";
import { MAX_REQUESTS_PER_MONTH, MAX_TOKENS_PER_REQUEST } from "../schema/workload";
import {
  INTAKE_JSON_SCHEMA,
  INTAKE_SYSTEM_PROMPT,
  MAX_INTAKE_OUTPUT_TOKENS,
  buildIntakeUserMessage,
} from "./prompt";
import {
  actualIntakeCostUsd,
  estimateWorstCaseUsd,
  normalizeIntakePayload,
  parseIntakeModelContent,
  parseIntakeOutput,
  validateIntakePayload,
} from "./parse";

/** Shape the strict JSON schema makes the provider return: every key present. */
function rawLine(overrides: Record<string, unknown> = {}) {
  return {
    label: "Support chat",
    provider: "openai",
    modelId: "gpt-6.3-astra",
    requestsPerMonth: 40_000,
    inputTokensPerRequest: 1_500,
    outputTokensPerRequest: 400,
    taskType: "chat",
    qualityRequirement: "good-enough",
    repeatedPrefixShare: 0.6,
    batchEligibleShare: 0.2,
    inferredFields: ["requestsPerMonth", "inputTokensPerRequest"],
    assumptions: ["Assumed 40,000 chats per month from 'about 40k'."],
    ...overrides,
  };
}

function rawPayload(overrides: Record<string, unknown> = {}) {
  return {
    lines: [rawLine()],
    summary: "Customer support bot on GPT.",
    ...overrides,
  };
}

describe("LLM output parsing and validation", () => {
  it("parses fenced JSON and normalizes labels, summary and assumptions", () => {
    const raw = rawPayload({
      lines: [
        rawLine({
          label: "  Support chat  ",
          assumptions: ["  Assumed 40k chats/month.  ", "   ", "Second point"],
        }),
      ],
      summary: "  Support bot on GPT  ",
    });
    const outcome = parseIntakeOutput(`\`\`\`json\n${JSON.stringify(raw)}\n\`\`\``);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.data.lines[0].label).toBe("Support chat");
      expect(outcome.data.lines[0].assumptions).toEqual([
        "Assumed 40k chats/month.",
        "Second point",
      ]);
      expect(outcome.data.summary).toBe("Support bot on GPT");
    }
  });

  it("omits empty label and summary strings instead of keeping blank text", () => {
    const raw = rawPayload({
      lines: [rawLine({ label: "   " })],
      summary: "",
    });
    const outcome = validateIntakePayload(raw);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.data.lines[0].label).toBeUndefined();
      expect("label" in outcome.data.lines[0]).toBe(false);
      expect(outcome.data.summary).toBeUndefined();
      expect("summary" in outcome.data).toBe(false);
    }
    const normalized = normalizeIntakePayload(raw) as {
      lines: Array<Record<string, unknown>>;
    };
    expect(normalized.lines[0].label).toBeUndefined();
  });

  it("rejects non-JSON, malformed and empty completions", () => {
    expect(parseIntakeModelContent("not json at all")).toBeNull();
    expect(parseIntakeModelContent("")).toBeNull();

    const bad = parseIntakeOutput("Sure! Here is your workload: {oops");
    expect(bad).toMatchObject({ ok: false, reason: "invalid_json" });

    const empty = parseIntakeOutput(JSON.stringify(rawPayload({ lines: [] })));
    expect(empty).toMatchObject({ ok: false, reason: "no_lines" });
  });

  it("rejects out-of-range, wrong-type and unbounded values from the model", () => {
    const cases: Array<Record<string, unknown>> = [
      { requestsPerMonth: 0 },
      { requestsPerMonth: -100 },
      { requestsPerMonth: 1.5 },
      { requestsPerMonth: MAX_REQUESTS_PER_MONTH + 1 },
      { requestsPerMonth: "40000" },
      { inputTokensPerRequest: 0 },
      { inputTokensPerRequest: MAX_TOKENS_PER_REQUEST + 1 },
      { outputTokensPerRequest: -1 },
      { outputTokensPerRequest: 2.5 },
      { repeatedPrefixShare: 1.2 },
      { repeatedPrefixShare: -0.01 },
      { repeatedPrefixShare: 0.5, batchEligibleShare: 2 },
      { taskType: "summarise" },
      { qualityRequirement: "cheap" },
      { provider: "not-a-provider" },
      { provider: "anthropic", modelId: "gpt-6.3-astra" },
      { modelId: "gpt-9-unicorn" },
      { inferredFields: ["notAField"] },
      { assumptions: "I assumed things" },
    ];

    for (const override of cases) {
      const outcome = parseIntakeOutput(
        JSON.stringify(rawPayload({ lines: [rawLine(override)] })),
      );
      expect(outcome.ok, JSON.stringify(override)).toBe(false);
      if (!outcome.ok) expect(outcome.reason, JSON.stringify(override)).toBe("schema");
    }

    const missing = rawLine();
    delete (missing as Record<string, unknown>).requestsPerMonth;
    expect(
      parseIntakeOutput(JSON.stringify(rawPayload({ lines: [missing] }))).ok,
    ).toBe(false);

    expect(parseIntakeOutput(JSON.stringify(null)).ok).toBe(false);
    expect(parseIntakeOutput(JSON.stringify({ lines: "nope" })).ok).toBe(false);
    expect(
      parseIntakeOutput(JSON.stringify(rawPayload({ lines: [null] }))).ok,
    ).toBe(false);
  });

  it("caps the number of extracted lines", () => {
    const lines = Array.from({ length: MAX_INTAKE_LINES + 1 }, () => rawLine());
    const outcome = parseIntakeOutput(JSON.stringify({ lines }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.reason).toBe("schema");
  });
});

describe("structured-output contract and prompt", () => {
  function collectKeys(value: unknown, keys: Set<string>): void {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) collectKeys(item, keys);
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      collectKeys(child, keys);
    }
  }

  function assertStrictSubset(node: unknown, path: string): void {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((item, index) => assertStrictSubset(item, `${path}[${index}]`));
      return;
    }
    const record = node as Record<string, unknown>;
    if (record.type === "object") {
      expect(record.additionalProperties, path).toBe(false);
      const properties = Object.keys(record.properties as Record<string, unknown>);
      expect([...(record.required as string[])].sort(), path).toEqual(properties.sort());
      for (const key of properties) {
        assertStrictSubset(
          (record.properties as Record<string, unknown>)[key],
          `${path}.${key}`,
        );
      }
    }
    if (record.type === "array") {
      assertStrictSubset(record.items, `${path}[]`);
    }
  }

  it("is valid for OpenAI strict mode: all properties required, no numeric bounds", () => {
    expect(INTAKE_JSON_SCHEMA.type).toBe("object");
    expect(INTAKE_JSON_SCHEMA.additionalProperties).toBe(false);
    assertStrictSubset(INTAKE_JSON_SCHEMA, "$");

    const keys = new Set<string>();
    collectKeys(INTAKE_JSON_SCHEMA, keys);
    for (const unsupported of [
      "minimum",
      "maximum",
      "exclusiveMinimum",
      "exclusiveMaximum",
      "minLength",
      "maxLength",
      "minItems",
      "maxItems",
      "pattern",
      "default",
    ]) {
      expect(keys.has(unsupported), unsupported).toBe(false);
    }

    const itemSchema = INTAKE_JSON_SCHEMA.properties.lines.items;
    expect([...itemSchema.properties.modelId.enum]).toEqual(
      MODELS.map((model) => model.id),
    );
    expect([...itemSchema.properties.provider.enum]).toEqual([...PROVIDERS]);
    expect([...itemSchema.properties.taskType.enum]).toEqual([...TASK_TYPES]);
    expect([...itemSchema.properties.qualityRequirement.enum]).toEqual([
      ...QUALITY_REQUIREMENTS,
    ]);
    expect([...itemSchema.properties.inferredFields.items.enum]).toEqual([
      ...INFERABLE_FIELDS,
    ]);
    expect(itemSchema.required).toContain("label");
    expect(INTAKE_JSON_SCHEMA.required).toContain("summary");
  });

  it("system prompt lists every catalog model and provider, and caps user input", () => {
    for (const provider of PROVIDERS) {
      expect(INTAKE_SYSTEM_PROMPT).toContain(provider);
    }
    for (const model of MODELS) {
      expect(INTAKE_SYSTEM_PROMPT).toContain(model.id);
    }
    for (const task of TASK_TYPES) {
      expect(INTAKE_SYSTEM_PROMPT).toContain(`"${task}"`);
    }
    expect(buildIntakeUserMessage("  hello  ")).toBe("hello");
    expect(buildIntakeUserMessage("x".repeat(5000)).length).toBe(2000);
  });
});

describe("LLM cost reservation math", () => {
  it("estimates worst-case cost from catalog pricing and the output cap", () => {
    const model = getModel("gpt-6.3-astra");
    const systemChars = 5000;
    const descriptionChars = 500;
    const expected =
      ((Math.ceil((systemChars + descriptionChars) / 3) + 120) *
        model.pricing.inputPerM +
        MAX_INTAKE_OUTPUT_TOKENS * model.pricing.outputPerM) /
      1_000_000;
    expect(
      estimateWorstCaseUsd(systemChars, descriptionChars, "gpt-6.3-astra"),
    ).toBeCloseTo(expected, 12);

    const short = estimateWorstCaseUsd(systemChars, 10, "gpt-6.3-astra");
    const long = estimateWorstCaseUsd(systemChars, 1900, "gpt-6.3-astra");
    expect(long).toBeGreaterThan(short);
    expect(short).toBeGreaterThan(0);
  });

  it("reserves the highest published rate for unknown models so they cannot under-reserve", () => {
    const systemChars = 5000;
    const descriptionChars = 500;
    const inputTokens = Math.ceil((systemChars + descriptionChars) / 3) + 120;
    const maxInputPerM = Math.max(...MODELS.map((model) => model.pricing.inputPerM));
    const maxOutputPerM = Math.max(...MODELS.map((model) => model.pricing.outputPerM));
    const expected =
      (inputTokens * maxInputPerM +
        MAX_INTAKE_OUTPUT_TOKENS * maxOutputPerM) /
      1_000_000;

    const unknown = estimateWorstCaseUsd(systemChars, descriptionChars, "mystery-model");
    expect(unknown).toBeCloseTo(expected, 12);
    expect(unknown).toBeGreaterThanOrEqual(
      estimateWorstCaseUsd(systemChars, descriptionChars, "gpt-6.3-astra"),
    );
    expect(unknown).toBeGreaterThan(
      estimateWorstCaseUsd(systemChars, descriptionChars, "global.anthropic.claude-sonnet-5-6"),
    );
    expect(unknown).toBeGreaterThan(0.1);
    expect(
      estimateWorstCaseUsd(systemChars, 1900, "mystery-model"),
    ).toBeGreaterThan(estimateWorstCaseUsd(systemChars, 10, "mystery-model"));
    expect(actualIntakeCostUsd("mystery-model", 1000, 500)).toBeNull();
  });

  it("prices known gateway intake models (OpenRouter and IsoQuant) so budget reconciliation stays accurate", () => {
    const short = estimateWorstCaseUsd(6000, 100, "deepseek/deepseek-v4.1-flash-1214");
    const long = estimateWorstCaseUsd(6000, 1900, "deepseek/deepseek-v4.1-flash-1214");
    expect(short).toBeGreaterThan(0);
    expect(long).toBeGreaterThan(short);
    expect(short).toBeLessThan(estimateWorstCaseUsd(6000, 100, "mystery-model"));
    expect(
      actualIntakeCostUsd("deepseek/deepseek-v4.1-flash-1214", 2000, 500),
    ).toBeCloseTo((2000 * 0.3 + 500 * 1.2) / 1_000_000, 12);
    expect(
      actualIntakeCostUsd("deepseek/deepseek-v4.1-flash-1214", 2000, null),
    ).toBeNull();

    // IsoQuant's latest alias and its documented aliases all bill at
    // $0.06 input / $0.39 output per 1M tokens.
    for (const model of [
      "deepseek-v4.1-flash",
      "deepseek-v4.1-flash-1214",
      "deepseek-v4.1-flash-1017-fast",
      "deepseek-v4.1-flash-1017",
    ]) {
      expect(actualIntakeCostUsd(model, 2000, 500)).toBeCloseTo(
        (2000 * 0.06 + 500 * 0.39) / 1_000_000,
        12,
      );
      expect(actualIntakeCostUsd(model, 2000, null)).toBeNull();
    }
    const isoShort = estimateWorstCaseUsd(6000, 100, "deepseek-v4.1-flash");
    const isoLong = estimateWorstCaseUsd(6000, 1900, "deepseek-v4.1-flash");
    expect(isoLong).toBeGreaterThan(isoShort);
    expect(isoLong).toBeGreaterThan(0);
    expect(isoShort).toBeLessThan(short);
  });

  it("prices Bedrock Claude Sonnet 5.6 intake models, including the regional premium", () => {
    const global = estimateWorstCaseUsd(
      6000,
      500,
      "global.anthropic.claude-sonnet-5-6",
    );
    const regional = estimateWorstCaseUsd(6000, 500, "in.anthropic.claude-sonnet-5-6");
    const expectedGlobal =
      ((Math.ceil((6000 + 500) / 3) + 120) * 2 +
        MAX_INTAKE_OUTPUT_TOKENS * 10) /
      1_000_000;
    expect(global).toBeCloseTo(expectedGlobal, 12);
    expect(regional).toBeGreaterThan(global);
    expect(regional).toBeCloseTo(expectedGlobal * 1.1, 12);
    expect(
      actualIntakeCostUsd("global.anthropic.claude-sonnet-5-6", 1000, 500),
    ).toBeCloseTo((1000 * 2 + 500 * 10) / 1_000_000, 12);
    expect(
      actualIntakeCostUsd("in.anthropic.claude-sonnet-5-6", 1000, 500),
    ).toBeCloseTo((1000 * 2.2 + 500 * 11) / 1_000_000, 12);
    expect(
      actualIntakeCostUsd("anthropic.claude-sonnet-5-6", 1000, 500),
    ).toBeCloseTo((1000 * 2.2 + 500 * 11) / 1_000_000, 12);
    expect(
      actualIntakeCostUsd("global.anthropic.claude-sonnet-5-6", 1000, null),
    ).toBeNull();

    // BEDROCK_MODEL_ID accepts inference-profile and foundation-model ARNs;
    // ARN forms resolve to the same published rates.
    const profileArn =
      "arn:aws:bedrock:ap-south-1:523948414839:inference-profile/global.anthropic.claude-sonnet-5-6";
    const foundationArn =
      "arn:aws:bedrock:ap-south-1::foundation-model/anthropic.claude-sonnet-5-6";
    expect(estimateWorstCaseUsd(6000, 500, profileArn)).toBeCloseTo(expectedGlobal, 12);
    expect(
      actualIntakeCostUsd(profileArn, 1000, 500),
    ).toBeCloseTo((1000 * 2 + 500 * 10) / 1_000_000, 12);
    expect(
      actualIntakeCostUsd(foundationArn, 1000, 500),
    ).toBeCloseTo((1000 * 2.2 + 500 * 11) / 1_000_000, 12);
    expect(
      actualIntakeCostUsd(
        "arn:aws:bedrock:ap-south-1:523948414839:application-inference-profile/abc123",
        1000,
        500,
      ),
    ).toBeNull();
  });

  it("reconciles against provider-reported token usage", () => {
    const model = getModel("claude-sonnet-5.5");
    expect(actualIntakeCostUsd("claude-sonnet-5.5", 1200, 350)).toBeCloseTo(
      (1200 * model.pricing.inputPerM + 350 * model.pricing.outputPerM) /
        1_000_000,
      12,
    );
    expect(actualIntakeCostUsd("claude-sonnet-5.5", 1200, null)).toBeNull();
    expect(actualIntakeCostUsd("claude-sonnet-5.5", null, null)).toBeNull();
    expect(actualIntakeCostUsd("claude-sonnet-5.5", 0, 0)).toBe(0);
  });
});
