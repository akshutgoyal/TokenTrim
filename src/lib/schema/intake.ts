import { z } from "zod";
import { MODELS_BY_ID } from "../catalog/models";
import { PROVIDERS, QUALITY_REQUIREMENTS, TASK_TYPES } from "../catalog/types";
import {
  MAX_INTAKE_CHARS,
  MAX_REQUESTS_PER_MONTH,
  MAX_TOKENS_PER_REQUEST,
} from "./workload";

/** Fields the LLM may mark as inferred rather than stated by the user. */
export const INFERABLE_FIELDS = [
  "provider",
  "modelId",
  "requestsPerMonth",
  "inputTokensPerRequest",
  "outputTokensPerRequest",
  "taskType",
  "qualityRequirement",
  "repeatedPrefixShare",
  "batchEligibleShare",
] as const;

export type InferableField = (typeof INFERABLE_FIELDS)[number];

export const MAX_INTAKE_LINES = 8;

/** Request body for POST /api/intake. Length cap is part of abuse protection. */
export const intakeRequestSchema = z.object({
  description: z
    .string()
    .trim()
    .min(10, "Please describe your workload in at least 10 characters.")
    .max(MAX_INTAKE_CHARS, `Keep the description under ${MAX_INTAKE_CHARS} characters.`),
});

/** One structured workload line returned by the LLM. */
export const intakeLineSchema = z
  .object({
    provider: z.enum(PROVIDERS),
    modelId: z.string().trim().min(1).max(80),
    requestsPerMonth: z
      .number()
      .int()
      .min(1, "requestsPerMonth must be at least 1")
      .max(MAX_REQUESTS_PER_MONTH),
    inputTokensPerRequest: z
      .number()
      .int()
      .min(1, "inputTokensPerRequest must be at least 1")
      .max(MAX_TOKENS_PER_REQUEST),
    outputTokensPerRequest: z.number().int().min(0).max(MAX_TOKENS_PER_REQUEST),
    taskType: z.enum(TASK_TYPES),
    qualityRequirement: z.enum(QUALITY_REQUIREMENTS),
    repeatedPrefixShare: z.number().min(0).max(1),
    batchEligibleShare: z.number().min(0).max(1),
    label: z.string().trim().max(80).optional(),
    inferredFields: z
      .array(z.enum(INFERABLE_FIELDS))
      .max(INFERABLE_FIELDS.length)
      .default([]),
    assumptions: z.array(z.string().trim().min(1).max(240)).max(6).default([]),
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
        path: ["provider"],
        message: `${model.name} is not offered by provider "${line.provider}"`,
      });
    }
  });

/**
 * Full structured-output contract for the plain-English intake LLM call.
 * An empty `lines` array is schema-valid so the route can tell "the model
 * found no workload" apart from "the model returned malformed data".
 */
export const intakeResultSchema = z.object({
  lines: z
    .array(intakeLineSchema)
    .max(MAX_INTAKE_LINES, `At most ${MAX_INTAKE_LINES} workload lines`),
  summary: z.string().trim().max(400).optional(),
});

export type IntakeRequest = z.input<typeof intakeRequestSchema>;
export type IntakeLine = z.output<typeof intakeLineSchema>;
export type IntakeResult = z.output<typeof intakeResultSchema>;
