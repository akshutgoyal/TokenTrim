"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { nanoid } from "nanoid";
import { MODELS_BY_ID, modelsByProvider } from "@/lib/catalog/models";
import {
  MODEL_CLASSES,
  PROVIDERS,
  QUALITY_REQUIREMENTS,
  QUALITY_TIERS,
  TASK_TYPES,
  type Provider,
} from "@/lib/catalog/types";
import { EXAMPLE_WORKLOAD } from "@/lib/examples";
import { ENGINE_VERSION, analyzeWorkload } from "@/lib/engine/analyze";
import {
  LEVER_IDS,
  type LeverId,
  type ReportResult,
  type WorkloadLine,
} from "@/lib/engine/types";
import { INFERABLE_FIELDS, type InferableField } from "@/lib/schema/intake";
import {
  MAX_INTAKE_CHARS,
  MAX_REQUESTS_PER_MONTH,
  MAX_TOKENS_PER_REQUEST,
  MAX_WORKLOAD_LINES,
  workloadLineSchema,
  workloadSchema,
} from "@/lib/schema/workload";

/** A workload line plus review metadata that never leaves the client. */
export interface EditableLine extends WorkloadLine {
  label?: string;
  /** Fields estimated by AI intake and not yet confirmed by the user. */
  inferredFields?: InferableField[];
  /** Plain-English notes explaining inferred values. */
  assumptions?: string[];
}

export interface IntakeMeta {
  summary?: string;
  model?: string;
  extractedAt: string;
}

export type IntakeStatus = "idle" | "loading" | "error" | "success";

export interface WorkloadStoreState {
  description: string;
  intakeStatus: IntakeStatus;
  intakeError: string | null;
  intakeMeta: IntakeMeta | null;
  lines: EditableLine[];
  result: ReportResult | null;
  resultStale: boolean;
  calculatedAt: string | null;
  reportSlug: string | null;
  fieldErrors: Record<string, string>;
  formError: string | null;
}

export interface WorkloadStoreActions {
  setDescription: (description: string) => void;
  setIntakeLoading: () => void;
  setIntakeError: (message: string) => void;
  applyIntakeResult: (
    lines: Omit<EditableLine, "id">[],
    meta: Omit<IntakeMeta, "extractedAt">,
  ) => void;
  updateLine: (id: string, patch: Partial<EditableLine>) => void;
  loadExample: () => void;
  addLine: () => void;
  removeLine: (id: string) => void;
  calculate: () => { ok: true } | { ok: false };
  setReportSlug: (slug: string) => void;
  reset: () => void;
}

export type WorkloadStore = WorkloadStoreState & WorkloadStoreActions;

export function makeEmptyLine(id: string): EditableLine {
  return {
    id,
    provider: "openai",
    modelId: "gpt-6.3-astra",
    requestsPerMonth: 0,
    inputTokensPerRequest: 0,
    outputTokensPerRequest: 0,
    taskType: "chat",
    qualityRequirement: "good-enough",
    repeatedPrefixShare: 0,
    batchEligibleShare: 0,
  };
}

function freshState(): WorkloadStoreState {
  return {
    description: "",
    intakeStatus: "idle",
    intakeError: null,
    intakeMeta: null,
    lines: [makeEmptyLine("line-1")],
    result: null,
    resultStale: false,
    calculatedAt: null,
    reportSlug: null,
    fieldErrors: {},
    formError: null,
  };
}

/** Strip client-only review fields before handing lines to the engine. */
export function toWorkloadLines(lines: EditableLine[]): WorkloadLine[] {
  return lines.map((line) => ({
    id: line.id,
    provider: line.provider,
    modelId: line.modelId,
    requestsPerMonth: line.requestsPerMonth,
    inputTokensPerRequest: line.inputTokensPerRequest,
    outputTokensPerRequest: line.outputTokensPerRequest,
    taskType: line.taskType,
    qualityRequirement: line.qualityRequirement,
    repeatedPrefixShare: line.repeatedPrefixShare,
    batchEligibleShare: line.batchEligibleShare,
  }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<T extends string>(
  value: unknown,
  values: readonly T[],
): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function sanitizeDraftInt(value: unknown, max: number): number {
  if (!isFiniteNumber(value)) return 0;
  return Math.min(max, Math.max(0, Math.trunc(value)));
}

function sanitizeDraftShare(value: unknown): number {
  if (!isFiniteNumber(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function sanitizePersistedLine(
  raw: unknown,
  seenIds: Set<string>,
): { line: EditableLine | null; repaired: boolean } {
  if (!isRecord(raw)) return { line: null, repaired: true };
  let repaired = false;

  // A saved draft can outlive a catalog edit or be hand-edited in devtools.
  // Repair the fields the editor dereferences instead of letting an unknown
  // model id crash `getModel` during hydration.
  const rawModelId =
    typeof raw.modelId === "string" ? raw.modelId.trim().slice(0, 80) : "";
  const rawModel = rawModelId ? MODELS_BY_ID.get(rawModelId) : undefined;
  let provider: Provider;
  if (isOneOf(raw.provider, PROVIDERS)) {
    provider = raw.provider;
  } else {
    provider = rawModel?.provider ?? "openai";
    repaired = true;
  }
  const modelId =
    rawModel && rawModel.provider === provider
      ? rawModel.id
      : defaultModelIdForProvider(provider);
  if (raw.modelId !== modelId) repaired = true;

  let id = typeof raw.id === "string" ? raw.id.trim().slice(0, 64) : "";
  if (!id || seenIds.has(id)) {
    do {
      id = `line-${nanoid(8)}`;
    } while (seenIds.has(id));
  }
  if (raw.id !== id) repaired = true;
  seenIds.add(id);

  const requestsPerMonth = sanitizeDraftInt(
    raw.requestsPerMonth,
    MAX_REQUESTS_PER_MONTH,
  );
  if (raw.requestsPerMonth !== requestsPerMonth) repaired = true;
  const inputTokensPerRequest = sanitizeDraftInt(
    raw.inputTokensPerRequest,
    MAX_TOKENS_PER_REQUEST,
  );
  if (raw.inputTokensPerRequest !== inputTokensPerRequest) repaired = true;
  const outputTokensPerRequest = sanitizeDraftInt(
    raw.outputTokensPerRequest,
    MAX_TOKENS_PER_REQUEST,
  );
  if (raw.outputTokensPerRequest !== outputTokensPerRequest) repaired = true;
  const repeatedPrefixShare = sanitizeDraftShare(raw.repeatedPrefixShare);
  if (raw.repeatedPrefixShare !== repeatedPrefixShare) repaired = true;
  const batchEligibleShare = sanitizeDraftShare(raw.batchEligibleShare);
  if (raw.batchEligibleShare !== batchEligibleShare) repaired = true;

  const taskType = isOneOf(raw.taskType, TASK_TYPES) ? raw.taskType : "chat";
  if (raw.taskType !== taskType) repaired = true;
  const qualityRequirement = isOneOf(raw.qualityRequirement, QUALITY_REQUIREMENTS)
    ? raw.qualityRequirement
    : "good-enough";
  if (raw.qualityRequirement !== qualityRequirement) repaired = true;

  let label: string | undefined;
  if (typeof raw.label === "string") {
    const trimmed = raw.label.trim().slice(0, 80);
    if (trimmed.length > 0) label = trimmed;
    if (trimmed !== raw.label && !(raw.label === "" && trimmed === "")) {
      repaired = true;
    }
  } else if (raw.label !== undefined) {
    repaired = true;
  }

  let inferredFields: InferableField[] | undefined;
  if (raw.inferredFields !== undefined) {
    if (Array.isArray(raw.inferredFields)) {
      const valid = raw.inferredFields.filter((item): item is InferableField =>
        isOneOf(item, INFERABLE_FIELDS),
      );
      const unique = Array.from(new Set(valid));
      inferredFields = unique;
      if (JSON.stringify(unique) !== JSON.stringify(raw.inferredFields)) {
        repaired = true;
      }
    } else {
      repaired = true;
    }
  }

  let assumptions: string[] | undefined;
  if (raw.assumptions !== undefined) {
    if (Array.isArray(raw.assumptions)) {
      const cleaned = raw.assumptions
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim().slice(0, 240))
        .filter((item) => item.length > 0)
        .slice(0, 6);
      assumptions = cleaned;
      if (JSON.stringify(cleaned) !== JSON.stringify(raw.assumptions)) {
        repaired = true;
      }
    } else {
      repaired = true;
    }
  }

  const line: EditableLine = {
    id,
    provider,
    modelId,
    requestsPerMonth,
    inputTokensPerRequest,
    outputTokensPerRequest,
    taskType,
    qualityRequirement,
    repeatedPrefixShare,
    batchEligibleShare,
    ...(label !== undefined ? { label } : {}),
    ...(inferredFields !== undefined ? { inferredFields } : {}),
    ...(assumptions !== undefined ? { assumptions } : {}),
  };
  return { line, repaired };
}

/**
 * Validate and repair a localStorage draft against the current catalog and
 * schemas. Valid drafts pass through unchanged; corrupt, truncated or stale
 * entries are repaired where possible, dropped when not, and always leave at
 * least one editable line.
 */
export function sanitizePersistedLines(raw: unknown): {
  lines: EditableLine[];
  repaired: boolean;
} {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { lines: [makeEmptyLine("line-1")], repaired: true };
  }
  let repaired = raw.length > MAX_WORKLOAD_LINES;
  const seenIds = new Set<string>();
  const lines: EditableLine[] = [];
  for (const entry of raw.slice(0, MAX_WORKLOAD_LINES)) {
    const result = sanitizePersistedLine(entry, seenIds);
    if (!result.line) {
      repaired = true;
      continue;
    }
    if (result.repaired) repaired = true;
    lines.push(result.line);
  }
  if (lines.length === 0) {
    return { lines: [makeEmptyLine("line-1")], repaired: true };
  }
  return { lines, repaired };
}

function hasLeverTotals(value: unknown): value is Record<LeverId, number> {
  return (
    isRecord(value) && LEVER_IDS.every((id) => isFiniteNumber(value[id]))
  );
}

function isValidModelOption(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.modelId === "string" &&
    MODELS_BY_ID.has(value.modelId) &&
    isOneOf(value.provider, PROVIDERS) &&
    typeof value.name === "string" &&
    isOneOf(value.modelClass, MODEL_CLASSES) &&
    isOneOf(value.qualityTier, QUALITY_TIERS) &&
    isFiniteNumber(value.monthlyCost) &&
    isFiniteNumber(value.costPerRequest) &&
    typeof value.isCurrent === "boolean" &&
    typeof value.isRecommended === "boolean" &&
    typeof value.tradeoff === "string"
  );
}

function isValidReportLine(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value.lineId !== "string" || value.lineId.length === 0) return false;
  if (!workloadLineSchema.safeParse(value.input).success) return false;
  if (
    typeof value.currentModelId !== "string" ||
    !MODELS_BY_ID.has(value.currentModelId) ||
    typeof value.recommendedModelId !== "string" ||
    !MODELS_BY_ID.has(value.recommendedModelId)
  ) {
    return false;
  }
  if (
    typeof value.currentModelName !== "string" ||
    typeof value.recommendedModelName !== "string" ||
    !isOneOf(value.currentProvider, PROVIDERS) ||
    !isOneOf(value.recommendedProvider, PROVIDERS)
  ) {
    return false;
  }
  for (const key of [
    "currentMonthlyCost",
    "recommendedStandardMonthlyCost",
    "optimizedMonthlyCost",
    "monthlySavings",
    "annualSavings",
    "savingsRate",
  ]) {
    if (!isFiniteNumber(value[key])) return false;
  }
  if (!hasLeverTotals(value.leverSavings)) return false;
  if (
    value.routedModelId !== null &&
    (typeof value.routedModelId !== "string" ||
      !MODELS_BY_ID.has(value.routedModelId))
  ) {
    return false;
  }
  if (
    !Array.isArray(value.topOptions) ||
    !value.topOptions.every(isValidModelOption)
  ) {
    return false;
  }
  return typeof value.reason === "string" && typeof value.qualityMismatch === "boolean";
}

function isValidEngineAssumptions(value: unknown): boolean {
  return (
    isRecord(value) &&
    Array.isArray(value.leverOrder) &&
    value.leverOrder.length === LEVER_IDS.length &&
    value.leverOrder.every((id, index) => id === LEVER_IDS[index]) &&
    isFiniteNumber(value.routingEasyShare) &&
    isFiniteNumber(value.committedCapacityDiscount) &&
    Array.isArray(value.routingEnabledFor) &&
    value.routingEnabledFor.every((requirement) =>
      isOneOf(requirement, QUALITY_REQUIREMENTS),
    ) &&
    typeof value.cacheWrites === "string" &&
    typeof value.batchRules === "string"
  );
}

export function sanitizePersistedResult(value: unknown): ReportResult | null {
  if (!isRecord(value) || value.engineVersion !== ENGINE_VERSION) return null;
  if (!isRecord(value.totals)) return null;
  for (const key of [
    "currentMonthlyCost",
    "optimizedMonthlyCost",
    "monthlySavings",
    "annualSavings",
    "savingsRate",
  ]) {
    if (!isFiniteNumber(value.totals[key])) return null;
  }
  if (!hasLeverTotals(value.leverTotals)) return null;
  if (!isValidEngineAssumptions(value.assumptions)) return null;
  if (
    !Array.isArray(value.lines) ||
    value.lines.length === 0 ||
    value.lines.length > MAX_WORKLOAD_LINES ||
    !value.lines.every(isValidReportLine)
  ) {
    return null;
  }
  return value as unknown as ReportResult;
}

function sanitizeIntakeMeta(value: unknown): IntakeMeta | null {
  if (!isRecord(value)) return null;
  const summary =
    typeof value.summary === "string" && value.summary.trim()
      ? value.summary.trim().slice(0, 400)
      : undefined;
  const model =
    typeof value.model === "string" && value.model.trim()
      ? value.model.trim().slice(0, 120)
      : undefined;
  const extractedAt = typeof value.extractedAt === "string" ? value.extractedAt : "";
  if (!summary && !model && !extractedAt) return null;
  return {
    ...(summary ? { summary } : {}),
    ...(model ? { model } : {}),
    extractedAt,
  };
}

/**
 * Merge a persisted draft over fresh state without trusting localStorage.
 * Keeps a valid result only when it matches the current engine version and
 * catalog; repairs drafts against the current directory of models.
 */
export function mergePersistedState<T extends WorkloadStoreState>(
  persisted: unknown,
  current: T,
): T {
  if (!isRecord(persisted)) return current;
  const { lines, repaired } = sanitizePersistedLines(persisted.lines);
  const result = sanitizePersistedResult(persisted.result);
  const reportSlug =
    result &&
    typeof persisted.reportSlug === "string" &&
    /^[A-Za-z0-9_-]{10,24}$/.test(persisted.reportSlug)
      ? persisted.reportSlug
      : null;
  return {
    ...current,
    description:
      typeof persisted.description === "string"
        ? persisted.description.slice(0, MAX_INTAKE_CHARS)
        : "",
    lines,
    intakeMeta: sanitizeIntakeMeta(persisted.intakeMeta),
    result,
    resultStale: result ? Boolean(persisted.resultStale) || repaired : false,
    calculatedAt:
      result && typeof persisted.calculatedAt === "string"
        ? persisted.calculatedAt
        : null,
    reportSlug,
  } as T;
}

type PersistedShape = Pick<
  WorkloadStoreState,
  | "description"
  | "lines"
  | "intakeMeta"
  | "result"
  | "resultStale"
  | "calculatedAt"
  | "reportSlug"
>;

export const useWorkloadStore = create<WorkloadStore>()(
  persist(
    (set, get) => ({
      ...freshState(),

      setDescription: (description) => set({ description }),

      setIntakeLoading: () =>
        set({ intakeStatus: "loading", intakeError: null }),

      setIntakeError: (message) =>
        set({ intakeStatus: "error", intakeError: message }),

      applyIntakeResult: (lines, meta) => {
        const withIds: EditableLine[] = lines.map((line) => ({
          ...line,
          id: `line-${nanoid(8)}`,
        }));
        set({
          lines: withIds.length > 0 ? withIds : [makeEmptyLine(`line-${nanoid(8)}`)],
          intakeStatus: "success",
          intakeError: null,
          intakeMeta: { ...meta, extractedAt: new Date().toISOString() },
          result: null,
          resultStale: false,
          calculatedAt: null,
          reportSlug: null,
          fieldErrors: {},
          formError: null,
        });
      },

      updateLine: (id, patch) => {
        const state = get();
        const nextLines = state.lines.map((line) => {
          if (line.id !== id) return line;
          const confirmed = (line.inferredFields ?? []).filter(
            (field) => !(field in patch),
          );
          return { ...line, ...patch, inferredFields: confirmed };
        });
        const nextFieldErrors = { ...state.fieldErrors };
        for (const key of Object.keys(nextFieldErrors)) {
          if (key.startsWith(`${id}.`)) {
            const field = key.slice(id.length + 1);
            if (field in patch) delete nextFieldErrors[key];
          }
        }
        set({
          lines: nextLines,
          fieldErrors: nextFieldErrors,
          formError: null,
          resultStale: state.result ? true : false,
          reportSlug: null,
        });
      },

      loadExample: () => {
        set({
          lines: EXAMPLE_WORKLOAD.map((line) => ({
            ...line,
            id: `line-${nanoid(8)}`,
          })),
          intakeStatus: "idle",
          intakeError: null,
          intakeMeta: null,
          result: null,
          resultStale: false,
          calculatedAt: null,
          reportSlug: null,
          fieldErrors: {},
          formError: null,
        });
      },

      addLine: () => {
        const state = get();
        if (state.lines.length >= 25) return;
        set({
          lines: [...state.lines, makeEmptyLine(`line-${nanoid(8)}`)],
          resultStale: state.result ? true : false,
          reportSlug: null,
        });
      },

      removeLine: (id) => {
        const state = get();
        if (state.lines.length <= 1) return;
        set({
          lines: state.lines.filter((line) => line.id !== id),
          resultStale: state.result ? true : false,
          reportSlug: null,
        });
      },

      calculate: () => {
        const state = get();
        const parsed = workloadSchema.safeParse({
          lines: state.lines,
        });
        if (!parsed.success) {
          const fieldErrors: Record<string, string> = {};
          const otherErrors: string[] = [];
          for (const issue of parsed.error.issues) {
            const [root, index, field] = issue.path;
            if (root === "lines" && typeof index === "number") {
              const line = state.lines[index];
              if (line && typeof field === "string") {
                fieldErrors[`${line.id}.${field}`] ??= issue.message;
                continue;
              }
            }
            otherErrors.push(issue.message);
          }
          set({
            fieldErrors,
            formError:
              otherErrors[0] ??
              `Please fix ${Object.keys(fieldErrors).length} highlighted field${
                Object.keys(fieldErrors).length === 1 ? "" : "s"
              } before calculating.`,
          });
          return { ok: false };
        }

        const result = analyzeWorkload({ lines: parsed.data.lines });
        set({
          result,
          resultStale: false,
          calculatedAt: new Date().toISOString(),
          reportSlug: null,
          fieldErrors: {},
          formError: null,
        });
        return { ok: true };
      },

      setReportSlug: (slug) => set({ reportSlug: slug }),

      reset: () => set(freshState()),
    }),
    {
      name: "tokentrim-workload-v1",
      version: 1,
      skipHydration: true,
      partialize: (state): PersistedShape => ({
        description: state.description,
        lines: state.lines,
        intakeMeta: state.intakeMeta,
        result: state.result,
        resultStale: state.resultStale,
        calculatedAt: state.calculatedAt,
        reportSlug: state.reportSlug,
      }),
      merge: mergePersistedState,
    },
  ),
);

/** Deterministic pick for a provider's default model (its flagship). */
export function defaultModelIdForProvider(
  provider: EditableLine["provider"],
): string {
  return modelsByProvider()[provider][0].id;
}
