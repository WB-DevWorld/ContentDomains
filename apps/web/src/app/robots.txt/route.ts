import { previewOrigin } from "@/features/connected/link-preview";
import { indexingOn, robotsText } from "@/features/connected/site-map";

export const dynamic = "force-dynamic";
export function GET(request: Request) {
  return new Response(robotsText(previewOrigin(process.env, request.headers), indexingOn()), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, max-age=3600" } });
}
