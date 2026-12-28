import { serverPageView, umamiOrigin, visitorIp, websiteId } from "@/features/analytics/site-stats";

// POST /stats/api/send (rewritten here in next.config.ts): passes one page view on to the shared
// Umami (M-164). Only page views for this server's own website are passed on, filtered again
// here. The shared Umami sits behind another proxy, so it would otherwise see this server's
// address as every visitor's: the server sets the visitor's own address (payload ip, and the
// X-Visitor-Ip header), for the country and the visitor number (which Umami changes at least once a month). Nothing is stored here.
export const dynamic = "force-dynamic";
const MAX_BYTES = 8 * 1024;
const empty = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

async function readCapped(request: Request): Promise<string | null> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES || !request.body) return null;
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) { await reader.cancel(); return null; }
    parts.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
}

export async function POST(request: Request) {
  const text = await readCapped(request);
  if (!text) return empty(400);
  let body: unknown;
  try { body = JSON.parse(text); } catch { return empty(400); }
  const ip = visitorIp(request.headers);
  const view = serverPageView(body, websiteId(process.env.UMAMI_WEBSITE_ID), ip);
  if (!view) return empty(204);
  const headers = new Headers({ "Content-Type": "application/json" });
  const agent = request.headers.get("user-agent");
  if (agent) headers.set("User-Agent", agent.slice(0, 512));
  const cache = request.headers.get("x-umami-cache");
  if (cache) headers.set("x-umami-cache", cache.slice(0, 2048));
  if (ip) headers.set("X-Visitor-Ip", ip);
  try {
    const answer = await fetch(umamiOrigin() + "/api/send", { method: "POST", headers, body: JSON.stringify(view), signal: AbortSignal.timeout(5000), cache: "no-store" });
    return new Response(await answer.text(), { status: answer.status, headers: { "Content-Type": answer.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" } });
  } catch {
    return empty(502);
  }
}
