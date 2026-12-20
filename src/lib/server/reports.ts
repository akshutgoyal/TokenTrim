import {
  StorageUnavailableError,
  getStorage,
  type StoredReport,
} from "./storage";

/** Slugs are nanoid(10) base64url-ish today; keep lookup bounds tight. */
export const REPORT_SLUG_PATTERN = /^[A-Za-z0-9_-]{10,24}$/;

/**
 * Load a stored report for the public page and OG image. Returns null for a
 * malformed slug, a missing report, an unconfigured store or a transient
 * storage error — callers respond with the friendly not-found page rather
 * than leaking infrastructure details.
 */
export async function loadStoredReport(
  slug: string,
): Promise<StoredReport | null> {
  if (!REPORT_SLUG_PATTERN.test(slug)) return null;
  try {
    return await getStorage().getReport(slug);
  } catch (error) {
    if (error instanceof StorageUnavailableError) return null;
    console.error("[tokentrim] failed to load report", error);
    return null;
  }
}
