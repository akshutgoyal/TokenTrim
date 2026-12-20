import type { ReportResult } from "../engine/types";

export interface ReportOgData {
  savingsMonthly: number;
  savingsRate: number;
  currentMonthly: number;
  optimizedMonthly: number;
  lineCount: number;
  engineVersion: string;
}

export function extractOgData(result: ReportResult): ReportOgData {
  const { totals, lines, engineVersion } = result;
  return {
    savingsMonthly: totals.monthlySavings,
    savingsRate: totals.savingsRate,
    currentMonthly: totals.currentMonthlyCost,
    optimizedMonthly: totals.optimizedMonthlyCost,
    lineCount: lines.length,
    engineVersion,
  };
}
