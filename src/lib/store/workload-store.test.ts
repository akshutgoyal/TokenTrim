import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeWorkload } from "@/lib/engine/analyze";
import type { WorkloadLine } from "@/lib/engine/types";
import { MAX_TOKENS_PER_REQUEST } from "@/lib/schema/workload";
import {
  defaultModelIdForProvider,
  makeEmptyLine,
  mergePersistedState,
  sanitizePersistedLines,
  sanitizePersistedResult,
  useWorkloadStore,
  type EditableLine,
} from "./workload-store";

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
  (globalThis as { window?: { localStorage: typeof localStorage } }).window = {
    localStorage,
  };
  return { data, localStorage };
});

afterEach(() => {
  useWorkloadStore.getState().reset();
  storage.data.clear();
});

function validLine(overrides: Partial<EditableLine> = {}): EditableLine {
  return {
    id: "line-a",
    provider: "anthropic",
    modelId: "claude-sonnet-5.5",
    requestsPerMonth: 12_000,
    inputTokensPerRequest: 800,
    outputTokensPerRequest: 200,
    taskType: "summarization",
    qualityRequirement: "good-enough",
    repeatedPrefixShare: 0.4,
    batchEligibleShare: 0.25,
    ...overrides,
  };
}

function validWorkloadLine(): WorkloadLine {
  return {
    id: "line-a",
    provider: "openai",
    modelId: "gpt-6.3-astra",
    requestsPerMonth: 40_000,
    inputTokensPerRequest: 3_000,
    outputTokensPerRequest: 250,
    taskType: "chat",
    qualityRequirement: "good-enough",
    repeatedPrefixShare: 0.7,
    batchEligibleShare: 0,
  };
}

describe("persisted workload draft sanitization", () => {
  it("keeps a valid persisted line and its review metadata unchanged", () => {
    const line = validLine({
      label: "Weekly summaries",
      inferredFields: ["requestsPerMonth", "inputTokensPerRequest"],
      assumptions: ["Assumed 12,000 summaries per month."],
    });

    const { lines, repaired } = sanitizePersistedLines([line]);

    expect(repaired).toBe(false);
    expect(lines).toEqual([line]);
  });

  it("repairs stale model ids, invalid enums, bad numbers and malformed metadata", () => {
    const { lines, repaired } = sanitizePersistedLines([
      {
        id: "line-x",
        provider: "anthropic",
        modelId: "retired-model-2000",
        requestsPerMonth: -50,
        inputTokensPerRequest: "lots",
        outputTokensPerRequest: 999_999_999,
        taskType: "telepathy",
        qualityRequirement: "whatever",
        repeatedPrefixShare: 2.4,
        batchEligibleShare: -1,
        label: { bad: true },
        inferredFields: ["modelId", "not-a-field", "modelId"],
        assumptions: ["  Valid note  ", 42, "", "x".repeat(300)],
      },
      "not-a-line",
    ]);

    expect(repaired).toBe(true);
    expect(lines).toHaveLength(1);
    const [line] = lines;
    expect(line.id).toBe("line-x");
    expect(line.provider).toBe("anthropic");
    expect(line.modelId).toBe(defaultModelIdForProvider("anthropic"));
    expect(line.requestsPerMonth).toBe(0);
    expect(line.inputTokensPerRequest).toBe(0);
    expect(line.outputTokensPerRequest).toBe(MAX_TOKENS_PER_REQUEST);
    expect(line.taskType).toBe("chat");
    expect(line.qualityRequirement).toBe("good-enough");
    expect(line.repeatedPrefixShare).toBe(1);
    expect(line.batchEligibleShare).toBe(0);
    expect(line.label).toBeUndefined();
    expect(line.inferredFields).toEqual(["modelId"]);
    expect(line.assumptions).toEqual(["Valid note", "x".repeat(240)]);
  });

  it("recovers provider from a known model, deduplicates ids and caps line count", () => {
    const inferred = sanitizePersistedLines([
      { ...validLine(), provider: "unknown-provider", modelId: "claude-sonnet-5.5" },
    ]);
    expect(inferred.lines[0].provider).toBe("anthropic");
    expect(inferred.lines[0].modelId).toBe("claude-sonnet-5.5");
    expect(inferred.repaired).toBe(true);

    const duplicate = sanitizePersistedLines([
      validLine(),
      validLine({ requestsPerMonth: 500 }),
    ]);
    expect(duplicate.repaired).toBe(true);
    expect(duplicate.lines).toHaveLength(2);
    expect(duplicate.lines[0].id).toBe("line-a");
    expect(duplicate.lines[1].id).not.toBe("line-a");
    expect(duplicate.lines[1].id).toMatch(/^line-/);

    const many = Array.from({ length: 30 }, (_, index) =>
      validLine({ id: `line-${index}` }),
    );
    const capped = sanitizePersistedLines(many);
    expect(capped.repaired).toBe(true);
    expect(capped.lines).toHaveLength(25);
    expect(capped.lines.map((line) => line.id)).toEqual(
      Array.from({ length: 25 }, (_, index) => `line-${index}`),
    );
  });

  it("falls back to one empty line when nothing in the draft is salvageable", () => {
    expect(sanitizePersistedLines([])).toEqual({
      lines: [makeEmptyLine("line-1")],
      repaired: true,
    });
    const allInvalid = sanitizePersistedLines([null, 3, "not-a-line"]);
    expect(allInvalid.repaired).toBe(true);
    expect(allInvalid.lines).toEqual([makeEmptyLine("line-1")]);
    expect(sanitizePersistedLines("garbage").lines).toEqual([
      makeEmptyLine("line-1"),
    ]);
  });
});

describe("persisted store merge", () => {
  it("restores a valid draft and matching engine result through the store merge option", async () => {
    const workloadLine = validWorkloadLine();
    const result = analyzeWorkload({ lines: [workloadLine] });
    const line: EditableLine = {
      ...workloadLine,
      label: "Support chat",
      inferredFields: ["requestsPerMonth"],
      assumptions: ["Assumed 40,000 chats per month."],
    };
    const persisted = {
      description: "Support bot on GPT-6.3 Astra",
      lines: [line],
      intakeMeta: {
        summary: "Support bot",
        model: "global.anthropic.claude-sonnet-5-6",
        extractedAt: "2026-12-23T00:00:00.000Z",
      },
      result,
      resultStale: false,
      calculatedAt: "2026-12-23T00:00:00.000Z",
      reportSlug: "AbCdEfGhIj",
    };

    expect(useWorkloadStore.persist.getOptions().merge).toBe(mergePersistedState);
    storage.localStorage.setItem(
      "tokentrim-workload-v1",
      JSON.stringify({ state: persisted, version: 1 }),
    );
    await useWorkloadStore.persist.rehydrate();

    const hydrated = useWorkloadStore.getState();
    expect(hydrated.description).toBe(persisted.description);
    expect(hydrated.lines).toEqual([line]);
    expect(hydrated.intakeMeta).toEqual(persisted.intakeMeta);
    expect(hydrated.result).toEqual(result);
    expect(hydrated.resultStale).toBe(false);
    expect(hydrated.calculatedAt).toBe(persisted.calculatedAt);
    expect(hydrated.reportSlug).toBe("AbCdEfGhIj");
  });

  it("drops corrupt results and sanitizes metadata, description and stale markers", () => {
    const line = validWorkloadLine();
    const result = analyzeWorkload({ lines: [line] });
    const current = useWorkloadStore.getState();

    const repairedDraft = mergePersistedState(
      {
        description: "d".repeat(2_500),
        lines: [{ ...line, modelId: "retired-model-2000" }],
        intakeMeta: { summary: { bad: true }, model: 42 },
        result,
        resultStale: false,
        calculatedAt: 123,
        reportSlug: "not-a-valid-slug!",
      },
      current,
    );
    expect(repairedDraft.description).toHaveLength(2_000);
    expect(repairedDraft.lines[0].modelId).toBe(
      defaultModelIdForProvider("openai"),
    );
    expect(repairedDraft.intakeMeta).toBeNull();
    expect(repairedDraft.result).toEqual(result);
    // The draft changed during repair, so a surviving result is marked stale.
    expect(repairedDraft.resultStale).toBe(true);
    expect(repairedDraft.calculatedAt).toBeNull();
    expect(repairedDraft.reportSlug).toBeNull();

    const corruptResult = mergePersistedState(
      {
        lines: [line],
        result: { ...result, totals: { monthlySavings: 999 } },
        resultStale: false,
        calculatedAt: "2026-12-23T00:00:00.000Z",
        reportSlug: "AbCdEfGhIj",
      },
      current,
    );
    expect(corruptResult.result).toBeNull();
    expect(corruptResult.resultStale).toBe(false);
    expect(corruptResult.calculatedAt).toBeNull();
    expect(corruptResult.reportSlug).toBeNull();

    expect(mergePersistedState(null, current)).toBe(current);
    expect(mergePersistedState("garbage", current)).toBe(current);
  });

  it("rejects results from another engine version or referencing missing models", () => {
    const result = analyzeWorkload({ lines: [validWorkloadLine()] });
    expect(sanitizePersistedResult({ ...result, engineVersion: "0.9.0" })).toBeNull();

    const missingRoute = structuredClone(result);
    missingRoute.lines[0]!.routedModelId = "retired-model-2000";
    expect(sanitizePersistedResult(missingRoute)).toBeNull();

    const missingOption = structuredClone(result);
    missingOption.lines[0]!.topOptions[0]!.modelId = "retired-model-2000";
    expect(sanitizePersistedResult(missingOption)).toBeNull();

    const missingTotals = structuredClone(result);
    delete (missingTotals.totals as Partial<typeof missingTotals.totals>)
      .monthlySavings;
    expect(sanitizePersistedResult(missingTotals)).toBeNull();

    expect(sanitizePersistedResult(result)).toEqual(result);
  });
});
