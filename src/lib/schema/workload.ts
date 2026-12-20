import { z } from "zod";
import { MODELS_BY_ID } from "../catalog/models";
import { PROVIDERS, QUALITY_REQUIREMENTS, TASK_TYPES } from "../catalog/types";

export const MAX_WORKLOAD_LINES = 25;
export const MAX_REQUESTS_PER_MONTH = 1_000_000_000;
export const MAX_TOKENS_PER_REQUEST = 10_000_000;
export const MAX_INTAKE_CHARS = 2_000;

/**
 * Canonical workload-line schema. Used by the API when a report is saved and
 * by the form before results are calculated.
 */
export const workloadLineSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    provider: z.enum(PROVIDERS),
    modelId: z.string().trim().min(1).max(80),
    requestsPerMonth: z
      .number()
      .int()
      .min(1, "Enter at least 1 request per month.")
      .max(MAX_REQUESTS_PER_MONTH),
    inputTokensPerRequest: z
      .number()
      .int()
      .min(1, "Enter at least 1 input token per request.")
      .max(MAX_TOKENS_PER_REQUEST),
    outputTokensPerRequest: z.number().int().min(0).max(MAX_TOKENS_PER_REQUEST),
    taskType: z.enum(TASK_TYPES),
    qualityRequirement: z.enum(QUALITY_REQUIREMENTS),
    repeatedPrefixShare: z.number().min(0).max(1),
    batchEligibleShare: z.number().min(0).max(1),
  })
  .superRefine((line, ctx) => {
    const model = MODELS_BY_ID.get(line.modelId);
    if (!model) {
      ctx.addIssue({
        code: "custom",
        path: ["modelId"],
        message: `Unknown model "${line.modelId}"`,
      });
      return;
    }
    if (model.provider !== line.provider) {
      ctx.addIssue({
        code: "custom",
        path: ["modelId"],
        message: `${model.name} is not offered by provider "${line.provider}"`,
      });
    }
  });

export const workloadSchema = z.object({
  lines: z
    .array(workloadLineSchema)
    .min(1, "Add at least one workload line")
    .max(MAX_WORKLOAD_LINES, `At most ${MAX_WORKLOAD_LINES} workload lines`),
});

/** Request body for POST /api/reports. The server recomputes the results. */
export const createReportRequestSchema = z.object({ workload: workloadSchema });

export type CreateReportRequestInput = z.input<typeof createReportRequestSchema>;
export type WorkloadLineInput = z.input<typeof workloadLineSchema>;
export type WorkloadLineParsed = z.output<typeof workloadLineSchema>;
export type WorkloadInput = z.input<typeof workloadSchema>;
export type WorkloadParsed = z.output<typeof workloadSchema>;
