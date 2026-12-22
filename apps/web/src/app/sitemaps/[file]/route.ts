import { previewOrigin } from "@/features/connected/link-preview";
import { sitemapEntries, sitemapResponse, sitemapXml } from "@/features/connected/site-map";

// One site map file: pages.xml, products.xml, posts-1.xml, profiles-1.xml (M-146).
export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const origin = previewOrigin(process.env, request.headers);
  return sitemapResponse(async () => {
    const entries = origin ? await sitemapEntries(file, { apiOrigin: process.env.INTERNAL_API_ORIGIN }) : null;
    return entries && sitemapXml(origin!, entries);
  });
}
