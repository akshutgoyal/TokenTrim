import { describe, expect, it } from "vitest";
import { MAX_WORKLOAD_LINES, workloadLineSchema, workloadSchema } from "./workload";

function validLine(overrides: Record<string, unknown> = {}) {
  return {
    id: "line-1",
    provider: "anthropic",
    modelId: "claude-sonnet-5.5",
    requestsPerMonth: 50_000,
    inputTokensPerRequest: 1_200,
    outputTokensPerRequest: 350,
    taskType: "rag",
    qualityRequirement: "good-enough",
    repeatedPrefixShare: 0.4,
    batchEligibleShare: 0.1,
    ...overrides,
  };
}

describe("workload schema", () => {
  it("accepts a valid workload and rejects provider/model mismatches", () => {
    expect(workloadSchema.safeParse({ lines: [validLine()] }).success).toBe(true);
    expect(
      workloadLineSchema.safeParse(validLine({ provider: "openai" })).success,
    ).toBe(false);
    expect(
      workloadLineSchema.safeParse(validLine({ modelId: "no-such-model" })).success,
    ).toBe(false);
  });

  it("rejects invalid numeric ranges and empty or oversized workloads", () => {
    expect(workloadLineSchema.safeParse(validLine({ repeatedPrefixShare: 1.2 })).success).toBe(
      false,
    );
    expect(workloadLineSchema.safeParse(validLine({ requestsPerMonth: -5 })).success).toBe(false);
    expect(workloadLineSchema.safeParse(validLine({ requestsPerMonth: 0 })).success).toBe(false);
    expect(workloadLineSchema.safeParse(validLine({ inputTokensPerRequest: 0 })).success).toBe(
      false,
    );
    expect(workloadLineSchema.safeParse(validLine({ outputTokensPerRequest: 1.5 })).success).toBe(
      false,
    );
    expect(workloadLineSchema.safeParse(validLine({ outputTokensPerRequest: 0 })).success).toBe(
      true,
    );
    expect(workloadSchema.safeParse({ lines: [] }).success).toBe(false);

    const tooMany = Array.from({ length: MAX_WORKLOAD_LINES + 1 }, (_, i) =>
      validLine({ id: `line-${i}` }),
    );
    expect(workloadSchema.safeParse({ lines: tooMany }).success).toBe(false);
  });
});
