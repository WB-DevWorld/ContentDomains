import { loaderScript, websiteId } from "@/features/analytics/site-stats";

// GET /stats-loader/: adds the Umami tracker when UMAMI_WEBSITE_ID is set on this server (M-125).
export const dynamic = "force-dynamic";
export function GET() {
  return new Response(loaderScript(websiteId(process.env.UMAMI_WEBSITE_ID)), {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
