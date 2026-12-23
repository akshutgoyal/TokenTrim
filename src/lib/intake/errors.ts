/** Shared intake-provider contract: errors, usage shape and timeout. */

export const INTAKE_TIMEOUT_MS = 20_000;

export class IntakeProviderError extends Error {
  readonly code: "ai_timeout" | "ai_error";
  readonly httpStatus?: number;

  constructor(
    code: "ai_timeout" | "ai_error",
    message: string,
    httpStatus?: number,
  ) {
    super(message);
    this.name = "IntakeProviderError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface IntakeModelCall {
  content: string;
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
  latencyMs: number;
}

export function asTokenCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
}

export function isAbortLike(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const name = error.name;
  const message = error.message.toLowerCase();
  return (
    name === "TimeoutError" ||
    name === "AbortError" ||
    name === "RequestTimeout" ||
    name === "ModelTimeoutException" ||
    message.includes("timeout") ||
    message.includes("aborted")
  );
}
