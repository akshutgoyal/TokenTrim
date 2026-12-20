import { NextResponse } from "next/server";

export function jsonError(
  status: number,
  code: string,
  message: string,
  headers?: HeadersInit,
): NextResponse {
  return NextResponse.json({ error: { code, message } }, { status, headers });
}

export type JsonBodyResult =
  | { ok: true; body: unknown }
  | { ok: false; reason: "invalid_json" | "too_large" };

const DEFAULT_MAX_BYTES = 16_384;

/**
 * Read and parse a JSON body with a hard size limit. Reading as text (rather
 * than trusting Content-Length) keeps the limit effective for chunked bodies.
 */
export async function readJsonBody(
  request: Request,
  maxBytes: number = DEFAULT_MAX_BYTES,
): Promise<JsonBodyResult> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return { ok: false, reason: "invalid_json" };
  }
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
  if (text.length > maxBytes) {
    return { ok: false, reason: "too_large" };
  }
  try {
    return { ok: true, body: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
}
