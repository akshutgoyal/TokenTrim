import { loadStoredReport } from "@/lib/server/reports";
import {
  OG_IMAGE_CONTENT_TYPE,
  OG_IMAGE_SIZE,
  buildFallbackOgImage,
  buildReportOgImage,
  extractOgData,
} from "@/lib/og/report-og";

export const alt = "TokenTrim LLM cost report";
export const size = OG_IMAGE_SIZE;
export const contentType = OG_IMAGE_CONTENT_TYPE;

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const report = await loadStoredReport(slug);
  if (!report) return buildFallbackOgImage();
  return buildReportOgImage(extractOgData(report.results));
}
