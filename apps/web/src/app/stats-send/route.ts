import { umamiOrigin, visitorIp } from "@/features/analytics/site-stats";

// POST /stats/api/send (rewritten here in next.config.ts): passes one page view on to the shared
// Umami (M-164). The shared Umami sits behind another proxy, so it would otherwise see this
// server's address as every visitor's: the visitor's own address goes in X-Visitor-Ip, which it
// reads first, for the country and the daily visitor number. Nothing is stored here.
export const dynamic = "force-dynamic";
const MAX_BYTES = 8 * 1024;

export async function POST(request: Request) {
  const body = await request.text();
  if (!body || body.length > MAX_BYTES) return new Response(null, { status: 400 });
  const headers = new Headers({ "Content-Type": "application/json" });
  const agent = request.headers.get("user-agent");
  if (agent) headers.set("User-Agent", agent.slice(0, 512));
  const cache = request.headers.get("x-umami-cache");
  if (cache) headers.set("x-umami-cache", cache.slice(0, 2048));
  const ip = visitorIp(request.headers);
  if (ip) headers.set("X-Visitor-Ip", ip);
  try {
    const answer = await fetch(umamiOrigin() + "/api/send", { method: "POST", headers, body, signal: AbortSignal.timeout(5000), cache: "no-store" });
    return new Response(await answer.text(), { status: answer.status, headers: { "Content-Type": answer.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" } });
  } catch {
    return new Response(null, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
