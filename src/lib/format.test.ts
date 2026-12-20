import { describe, expect, it } from "vitest";
import { formatCompact, formatPercent, formatPerRequest, formatUsd, formatUsdHeadline } from "./format";

describe("format helpers", () => {
  it("formats money with cents under $1,000 and whole dollars above", () => {
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(12.3)).toBe("$12.30");
    expect(formatUsd(999.99)).toBe("$999.99");
    expect(formatUsd(1000)).toBe("$1,000");
    expect(formatUsd(1234.5)).toBe("$1,235");
    expect(formatUsd(-14)).toBe("-$14.00");
    expect(formatUsd(Number.NaN)).toBe("$0.00");
  });

  it("keeps cents for small headline figures and rounds larger ones", () => {
    expect(formatUsdHeadline(0)).toBe("$0");
    expect(formatUsdHeadline(42.5)).toBe("$42.50");
    expect(formatUsdHeadline(100)).toBe("$100");
    expect(formatUsdHeadline(24123.45)).toBe("$24,123");
  });

  it("formats per-request prices, percentages and compact counts", () => {
    expect(formatPerRequest(0)).toBe("$0");
    expect(formatPerRequest(0.00035)).toBe("$0.00035");
    expect(formatPerRequest(0.035)).toBe("$0.0350");
    expect(formatPerRequest(1.75)).toBe("$1.75");
    expect(formatPercent(0.3)).toBe("30%");
    expect(formatPercent(0.425)).toBe("43%");
    expect(formatPercent(0.425, 1)).toBe("42.5%");
    expect(formatCompact(40000)).toBe("40k");
    expect(formatCompact(1200000)).toBe("1.2M");
    expect(formatCompact(950)).toBe("950");
  });
});
