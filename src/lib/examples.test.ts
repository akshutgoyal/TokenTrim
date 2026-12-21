import { describe, expect, it } from "vitest";
import { analyzeWorkload } from "@/lib/engine/analyze";
import { getModel } from "@/lib/catalog/models";
import { workloadSchema } from "@/lib/schema/workload";
import { EXAMPLE_DESCRIPTION, EXAMPLE_WORKLOAD } from "./examples";

describe("example workload", () => {
  it("is a valid two-line workload that produces a large saving", () => {
    const parsed = workloadSchema.safeParse({
      lines: EXAMPLE_WORKLOAD.map((line, index) => ({
        ...line,
        id: `example-${index + 1}`,
      })),
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const result = analyzeWorkload({ lines: parsed.data.lines });
    expect(result.lines).toHaveLength(2);
    expect(result.totals.monthlySavings).toBeGreaterThan(1_000);
    expect(result.leverTotals["committed-capacity"]).toBeGreaterThan(0);
  });

  it("uses catalog models on the provider named in the example", () => {
    for (const line of EXAMPLE_WORKLOAD) {
      const model = getModel(line.modelId);
      expect(model.id).toBe(line.modelId);
      expect(model.provider).toBe(line.provider);
    }
    expect(EXAMPLE_DESCRIPTION).toContain("GPT-6.3 Astra");
  });
});
