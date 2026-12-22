import { previewOrigin } from "@/features/connected/link-preview";
import { sitemapCounts, sitemapFiles, sitemapIndexXml, sitemapResponse } from "@/features/connected/site-map";

// The list of site map files (M-146).
export const dynamic = "force-dynamic";
export function GET(request: Request) {
  const origin = previewOrigin(process.env, request.headers);
  return sitemapResponse(async () => origin && sitemapIndexXml(origin, sitemapFiles(await sitemapCounts({ apiOrigin: process.env.INTERNAL_API_ORIGIN }))));
}
