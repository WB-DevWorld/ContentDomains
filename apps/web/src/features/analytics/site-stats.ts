// Site analytics with the shared Umami (M-125, M-164). One Umami serves every site of the
// owner's businesses (https://visits.cetechbpa.com, WB-DevWorld/Monitoring-Stack). Pages still
// load it from Matlao's own address: /stats/script.js is the stats-script route (no visitor headers) and
// /stats/api/send is a route that passes each visit on with the visitor's network address, so
// no outside host is added to the security policy and no cookie is set. The website id differs
// between staging and production, so it is read when the page loads (UMAMI_WEBSITE_ID), not at
// build. Search strings and #hashes are never sent, Do Not Track is respected, and pages that can
// hold an order, a person or a private link are left out before anything is sent.
import { isIP } from "node:net";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Where the shared Umami answers, unless the build or the server names another. */
export const DEFAULT_UMAMI_ORIGIN = "https://visits.cetechbpa.com";

/** A valid Umami website id, or null (site analytics off). */
export function websiteId(value: string | undefined): string | null {
  const id = value?.trim().toLowerCase();
  return id && UUID.test(id) ? id : null;
}

/**
 * Pages that are never counted: a member's own account, orders, bookings, payments, wallet,
 * drafts and staff pages, and private share links. The whole page is left out, not only its
 * address. Keep in step with apps/web/src/app.
 */
export const PRIVATE_PATHS = [
  "/account", "/activity", "/admin", "/auth-complete", "/bookings", "/curated-accounts", "/insights",
  "/intelligence/invoice", "/intelligence/report", "/library", "/listings", "/me", "/moderation", "/offerings", "/promote/results",
  "/review-queue", "/saved", "/settings", "/share", "/shop/bag", "/shop/orders", "/shop/pay",
  "/shop/request", "/shop/return", "/shop/saved", "/studio", "/wallet",
];

/**
 * The filter for every page view, run in the browser (as source text in the loader) and again on
 * the server in the stats-send route. Umami's tracker sends the full address, so the path is read
 * from it. It drops private pages and any path with something that looks like an id or a code,
 * puts a maker's name back to a pattern, keeps only the site of a referrer and never sends the
 * page title (it can hold a member's name). The loader copies this function's source text, so it
 * must use nothing defined outside it: only its arguments and browser built-ins.
 */
export function beforeSend(type: string, payload: { url?: unknown; referrer?: unknown; [key: string]: unknown } | null, privatePaths: string[] = PRIVATE_PATHS, origin = "") {
  if (!payload || typeof payload.url !== "string") return false;
  let page: URL;
  try { page = new URL(payload.url, origin || "https://invalid.local"); } catch { return false; }
  let path = page.pathname || "/";
  try {
    path = decodeURIComponent(path).replace(/\/{2,}/g, "/");
    // Next does not treat an encoded slash as a separator, so /me/..%2Fexplore/ is still a /me/
    // address: any "." or ".." segment drops the page rather than being resolved.
    if (path.split("/").some(part => part === "." || part === "..")) return false;
  } catch { return false; }
  if (!path.endsWith("/")) path += "/";
  for (const prefix of privatePaths) if (path === prefix || path.startsWith(prefix.endsWith("/") ? prefix : prefix + "/")) return false;
  path = path.replace(/^\/maker\/[^/]+\//, "/maker/:name/")
    // A readable address (M-175) holds a title or a name: counted as the page it is.
    .replace(/^\/looks\/[^/]+\/$/, "/post/").replace(/^\/people\/[^/]+\/$/, "/profile/");
  if (/[0-9a-f]{8}-[0-9a-f]{4}|\d{4,}|[A-Za-z0-9_-]{24,}/i.test(path)) return false;
  const site = origin || page.origin;
  // The decoded path was only for the checks: send it encoded, so a decoded ? or # is not read as a query.
  const out: Record<string, unknown> = { ...payload, url: (origin ? site : page.origin === "https://invalid.local" ? "" : page.origin) + encodeURI(path).replace(/[?#]/g, encodeURIComponent) };
  delete out.title;
  if (typeof payload.referrer === "string" && payload.referrer) {
    try {
      const ref = new URL(payload.referrer, site);
      out.referrer = ref.origin === site ? "" : ref.origin;
    } catch { out.referrer = ""; }
  }
  void type;
  return out;
}

/**
 * The page view to pass on to the shared Umami, or null to drop it: only an "event" for this
 * server's own website, filtered again here (a visitor can skip the browser filter), with the
 * visitor's address set by the server and nothing the visitor claims about their address or device.
 */
export function serverPageView(body: unknown, website: string | null, ip: string | null): Record<string, unknown> | null {
  if (!website || !body || typeof body !== "object") return null;
  const { type, payload } = body as { type?: unknown; payload?: unknown };
  if (type !== "event" || !payload || typeof payload !== "object") return null;
  const view = payload as Record<string, unknown>;
  if (typeof view.url !== "string") return null;
  if (typeof view.website !== "string" || view.website.toLowerCase() !== website) return null;
  const host = typeof view.hostname === "string" && /^[a-z0-9.-]{1,253}(:\d{1,5})?$/i.test(view.hostname) ? view.hostname : "";
  if (!host) return null;
  const clean = beforeSend("event", view, PRIVATE_PATHS, "https://" + host);
  if (!clean || typeof clean !== "object") return null;
  const out: Record<string, unknown> = { ...clean };
  for (const key of ["ip", "userAgent", "browser", "os", "device", "id", "distinctId", "name", "data", "tag", "timestamp"]) delete out[key];
  if (ip) out.ip = ip;
  return { type: "event", payload: out };
}

/** The small script that adds Umami's tracker, or an empty script when analytics is off. */
export function loaderScript(id: string | null): string {
  if (!id) return "";
  return `(()=>{if(document.querySelector("script[data-website-id]"))return;const P=${JSON.stringify(PRIVATE_PATHS)};` +
    `window.matlaoStatsBeforeSend=function(t,p){return (${beforeSend.toString()})(t,p,P,location.origin);};` +
    `const s=document.createElement("script");s.defer=true;s.src="/stats/script.js";` +
    `s.dataset.websiteId=${JSON.stringify(id)};s.dataset.hostUrl=location.origin+"/stats";s.dataset.excludeSearch="true";s.dataset.excludeHash="true";s.dataset.doNotTrack="true";s.dataset.beforeSend="matlaoStatsBeforeSend";` +
    `document.head.appendChild(s);})();`;
}

const TRACKER_MAX_BYTES = 64 * 1024;
const TRACKER_FRESH_MS = 60 * 60 * 1000;
const TRACKER_RETRY_MS = 60 * 1000;
let tracker: { body: string; at: number } | null = null;
let lastTry = -Infinity;
let pending: Promise<void> | null = null;

async function fetchTracker(fetcher: typeof fetch, now: number) {
  lastTry = now;
  try {
    const answer = await fetcher(umamiOrigin() + "/script.js", { method: "GET", headers: { Accept: "text/javascript" }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000) });
    const length = Number(answer.headers.get("content-length") ?? 0);
    if (!answer.ok || length > TRACKER_MAX_BYTES) { await answer.body?.cancel(); return; }
    const bytes = new Uint8Array(await answer.arrayBuffer());
    if (bytes.byteLength && bytes.byteLength <= TRACKER_MAX_BYTES) tracker = { body: new TextDecoder().decode(bytes), at: now };
  } catch { /* keep the last good copy */ }
}

/**
 * Umami's tracker script, fetched by the server with no visitor headers at all (no cookie,
 * authorization, address or browser details) and kept in memory for an hour. Requests share one
 * fetch, and after a failure the next try waits a minute. A failed fetch serves the last good
 * copy, or an empty script that browsers must not keep, so pages never break and counting comes
 * back as soon as Umami does.
 */
export async function trackerResponse(fetcher: typeof fetch = fetch, now = Date.now()): Promise<Response> {
  const stale = !tracker || now - tracker.at > TRACKER_FRESH_MS;
  if (stale && !pending && now - lastTry >= TRACKER_RETRY_MS) pending = fetchTracker(fetcher, now).finally(() => { pending = null; });
  if (stale && pending && !tracker) await pending;
  const body = tracker?.body ?? "";
  return new Response(body, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": body ? "public, max-age=3600" : "no-store" } });
}

/** Forget the kept tracker (tests). */
export function resetTracker() { tracker = null; lastTry = -Infinity; pending = null; }

/** The Umami address for this server: UMAMI_INTERNAL_ORIGIN when it is a plain http(s) origin, else the shared one. */
export function umamiOrigin(value = process.env.UMAMI_INTERNAL_ORIGIN): string {
  try {
    const url = new URL(value ?? "");
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password && url.pathname === "/") return url.origin;
  } catch { /* fall back */ }
  return DEFAULT_UMAMI_ORIGIN;
}

/**
 * The visitor's network address, for Umami's country and visitor counts. Behind Cloudflare
 * (AUTH_TRUST_CF_CONNECTING_IP=true, as the API) it is CF-Connecting-IP; otherwise the last
 * X-Forwarded-For entry, the one the server's own proxy (Traefik) added. Never a value the
 * visitor could choose. Null when there is none.
 */
export function visitorIp(headers: Headers, trustCloudflare = process.env.AUTH_TRUST_CF_CONNECTING_IP === "true"): string | null {
  if (trustCloudflare) {
    const edge = headers.get("cf-connecting-ip")?.trim() ?? "";
    if (isIP(edge)) return edge;
  }
  const hops = (headers.get("x-forwarded-for") ?? "").split(",").map(part => part.trim()).filter(Boolean);
  const last = hops.at(-1) ?? "";
  return isIP(last) ? last : null;
}
