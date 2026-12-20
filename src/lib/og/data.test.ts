import { describe, expect, it } from "vitest";
import { analyzeWorkload } from "../engine/analyze";
import { extractOgData } from "./data";

describe("report OG data", () => {
  it("extracts only aggregate figures suitable for a public preview card", () => {
    const result = analyzeWorkload({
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
        {
          id: "line-2",
          provider: "anthropic",
          modelId: "claude-sonnet-5.5",
          requestsPerMonth: 10_000,
          inputTokensPerRequest: 3_000,
          outputTokensPerRequest: 500,
          taskType: "summarization",
          qualityRequirement: "good-enough",
          repeatedPrefixShare: 0.4,
          batchEligibleShare: 1,
        },
      ],
    });
    const data = extractOgData(result);
    expect(data).toEqual({
      savingsMonthly: result.totals.monthlySavings,
      savingsRate: result.totals.savingsRate,
      currentMonthly: result.totals.currentMonthlyCost,
      optimizedMonthly: result.totals.optimizedMonthlyCost,
      lineCount: 2,
      engineVersion: result.engineVersion,
    });
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain("gpt-6.3-astra");
    expect(serialized).not.toContain("claude-sonnet");
    expect(serialized).not.toContain("40000");
  });
});
