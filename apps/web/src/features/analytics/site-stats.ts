// Site analytics with the shared Umami (M-125, M-164). One Umami serves every site of the
// owner's businesses (https://visits.cetechbpa.com, WB-DevWorld/Monitoring-Stack). Pages still
// load it from Matlao's own address: /stats/script.js is a rewrite in next.config.ts and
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
  "/shop/return", "/shop/saved", "/studio", "/wallet",
];

/**
 * The browser-side filter, as source text for the loader. It drops private pages and any path
 * with something that looks like an id or a code, puts a maker's name back to a pattern, and keeps
 * only the origin of a referrer, and never sends the page title. Exported as a function so tests run the same logic.
 */
export function beforeSend(type: string, payload: { url?: unknown; referrer?: unknown; [key: string]: unknown } | null, privatePaths: string[] = PRIVATE_PATHS, origin = "") {
  if (!payload || typeof payload.url !== "string") return payload;
  let path = payload.url.split(/[?#]/)[0] || "/";
  if (!path.endsWith("/")) path += "/";
  for (const prefix of privatePaths) if (path === prefix || path.startsWith(prefix.endsWith("/") ? prefix : prefix + "/")) return false;
  path = path.replace(/^\/maker\/[^/]+\//, "/maker/:name/");
  if (/[0-9a-f]{8}-[0-9a-f]{4}|\d{4,}|[A-Za-z0-9_-]{24,}/i.test(path)) return false;
  // Page titles can hold a member's name (profiles, posts without a heading): never sent.
  const out: Record<string, unknown> = { ...payload, url: path };
  delete out.title;
  if (typeof payload.referrer === "string" && payload.referrer) {
    try {
      const ref = new URL(payload.referrer, origin || undefined);
      out.referrer = ref.origin === origin ? "" : ref.origin;
    } catch { out.referrer = ""; }
  }
  void type;
  return out;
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
