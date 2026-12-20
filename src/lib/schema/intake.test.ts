import { describe, expect, it } from "vitest";
import {
  MAX_INTAKE_LINES,
  intakeRequestSchema,
  intakeResultSchema,
} from "./intake";
import { MAX_INTAKE_CHARS } from "./workload";

function validLine(overrides: Record<string, unknown> = {}) {
  return {
    provider: "openai",
    modelId: "gpt-6.3-astra",
    requestsPerMonth: 40_000,
    inputTokensPerRequest: 1_500,
    outputTokensPerRequest: 400,
    taskType: "chat",
    qualityRequirement: "good-enough",
    repeatedPrefixShare: 0.5,
    batchEligibleShare: 0.2,
    inferredFields: ["requestsPerMonth", "repeatedPrefixShare"],
    ...overrides,
  };
}

describe("intake result schema (LLM structured output)", () => {
  it("accepts a well-formed LLM payload and defaults optional lists", () => {
    const parsed = intakeResultSchema.parse({
      lines: [validLine({ inferredFields: undefined, assumptions: undefined })],
      summary: "Support bot plus nightly ticket tagging.",
      extraKeyTheModelInvented: "ignored",
    });
    expect(parsed.lines).toHaveLength(1);
    expect(parsed.lines[0].inferredFields).toEqual([]);
    expect(parsed.lines[0].assumptions).toEqual([]);
    expect(parsed.summary).toBe("Support bot plus nightly ticket tagging.");
    expect("extraKeyTheModelInvented" in parsed).toBe(false);
  });

  it("keeps labels, inferred flags and assumptions when valid", () => {
    const parsed = intakeResultSchema.parse({
      lines: [
        validLine({
          label: "Support bot",
          assumptions: ["Assumed 40k chats/month from 'about 40k chats'"],
        }),
      ],
    });
    expect(parsed.lines[0].label).toBe("Support bot");
    expect(parsed.lines[0].inferredFields).toContain("requestsPerMonth");
    expect(parsed.lines[0].assumptions).toHaveLength(1);
  });

  it("rejects hallucinated model ids and provider/model mismatches", () => {
    const unknown = intakeResultSchema.safeParse({
      lines: [validLine({ modelId: "gpt-9-unicorn" })],
    });
    expect(unknown.success).toBe(false);
    if (!unknown.success) {
      expect(unknown.error.issues[0].path).toEqual(["lines", 0, "modelId"]);
    }

    const mismatch = intakeResultSchema.safeParse({
      lines: [validLine({ provider: "anthropic", modelId: "gpt-6.3-astra" })],
    });
    expect(mismatch.success).toBe(false);
  });

  it("rejects missing fields, out-of-range shares, bad counts and empty output", () => {
    const missing = validLine();
    delete (missing as Record<string, unknown>).requestsPerMonth;
    expect(intakeResultSchema.safeParse({ lines: [missing] }).success).toBe(false);

    expect(
      intakeResultSchema.safeParse({ lines: [validLine({ repeatedPrefixShare: 1.5 })] })
        .success,
    ).toBe(false);
    expect(
      intakeResultSchema.safeParse({ lines: [validLine({ batchEligibleShare: -0.1 })] })
        .success,
    ).toBe(false);
    expect(
      intakeResultSchema.safeParse({ lines: [validLine({ requestsPerMonth: 12.5 })] }).success,
    ).toBe(false);
    expect(
      intakeResultSchema.safeParse({ lines: [validLine({ inputTokensPerRequest: -1 })] })
        .success,
    ).toBe(false);
    expect(
      intakeResultSchema.safeParse({
        lines: [validLine({ inferredFields: ["notAField"] })],
      }).success,
    ).toBe(false);
    expect(
      intakeResultSchema.safeParse({ lines: [validLine({ requestsPerMonth: 0 })] })
        .success,
    ).toBe(false);
    expect(intakeResultSchema.safeParse(null).success).toBe(false);
    expect(intakeResultSchema.safeParse({ lines: "nope" }).success).toBe(false);

    const tooMany = Array.from({ length: MAX_INTAKE_LINES + 1 }, () => validLine());
    expect(intakeResultSchema.safeParse({ lines: tooMany }).success).toBe(false);
  });

  it("accepts an empty lines array so the route can report 'no workload found'", () => {
    const parsed = intakeResultSchema.safeParse({ lines: [], summary: "No usage described." });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.lines).toEqual([]);
    }
  });

  it("validates the intake request description length", () => {
    expect(intakeRequestSchema.safeParse({ description: "short" }).success).toBe(false);
    expect(
      intakeRequestSchema.safeParse({ description: "x".repeat(MAX_INTAKE_CHARS + 1) }).success,
    ).toBe(false);

    const ok = intakeRequestSchema.parse({
      description: "  We run a support bot on GPT-6.3 Astra, about 40k chats a month.  ",
    });
    expect(ok.description.startsWith("We run a support bot")).toBe(true);
  });
});
