"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { nanoid } from "nanoid";
import { modelsByProvider } from "@/lib/catalog/models";
import { EXAMPLE_WORKLOAD } from "@/lib/examples";
import { ENGINE_VERSION, analyzeWorkload } from "@/lib/engine/analyze";
import type {
  ReportResult,
  WorkloadLine,
} from "@/lib/engine/types";
import { workloadSchema } from "@/lib/schema/workload";
import type { InferableField } from "@/lib/schema/intake";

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
      merge: (persisted, current) => {
        if (!persisted || typeof persisted !== "object") return current;
        const saved = persisted as Partial<PersistedShape>;
        const lines =
          Array.isArray(saved.lines) && saved.lines.length > 0
            ? saved.lines
            : current.lines;
        const savedResult =
          saved.result && saved.result.engineVersion === ENGINE_VERSION
            ? saved.result
            : null;
        return {
          ...current,
          description:
            typeof saved.description === "string" ? saved.description : "",
          lines,
          intakeMeta: saved.intakeMeta ?? null,
          result: savedResult,
          resultStale: savedResult ? Boolean(saved.resultStale) : false,
          calculatedAt: savedResult ? (saved.calculatedAt ?? null) : null,
          reportSlug: savedResult ? (saved.reportSlug ?? null) : null,
        };
      },
    },
  ),
);

/** Deterministic pick for a provider's default model (its flagship). */
export function defaultModelIdForProvider(
  provider: EditableLine["provider"],
): string {
  return modelsByProvider()[provider][0].id;
}
