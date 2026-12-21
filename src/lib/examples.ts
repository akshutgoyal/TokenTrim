import type { WorkloadLine } from "@/lib/engine/types";

/** Example described in the AI intake panel. */
export const EXAMPLE_DESCRIPTION =
  "We run a support bot on GPT-6.3 Astra, about 40k chats a month, with a long shared system prompt. Every night a batch job on GPT-6 Luna tags 200k support tickets.";

export type ExampleWorkloadLine = Omit<WorkloadLine, "id"> & {
  label?: string;
  assumptions?: string[];
};

/**
 * The same two-line workload the intake mock returns, loadable straight into
 * the manual form so the analyzer can be tried without an LLM key.
 */
export const EXAMPLE_WORKLOAD: ExampleWorkloadLine[] = [
  {
    provider: "openai",
    modelId: "gpt-6.3-astra",
    requestsPerMonth: 40_000,
    inputTokensPerRequest: 3_000,
    outputTokensPerRequest: 250,
    taskType: "chat",
    qualityRequirement: "good-enough",
    repeatedPrefixShare: 0.7,
    batchEligibleShare: 0,
    label: "Support chat",
  },
  {
    provider: "openai",
    modelId: "gpt-6-luna",
    requestsPerMonth: 200_000,
    inputTokensPerRequest: 500,
    outputTokensPerRequest: 40,
    taskType: "classification",
    qualityRequirement: "good-enough",
    repeatedPrefixShare: 0.6,
    batchEligibleShare: 1,
    label: "Nightly ticket tagging",
  },
];
