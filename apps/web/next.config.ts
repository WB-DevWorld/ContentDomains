import type { NextConfig } from "next";
const mode = process.env.NEXT_PUBLIC_MATLAO_MODE ?? "connected";
if (mode !== "connected") throw new Error("Only the connected build exists. The prototype is in references/prototypes/v10.");
const apiOrigin = new URL(process.env.INTERNAL_API_ORIGIN ?? "http://matlao-api:3001");
if (!["http:", "https:"].includes(apiOrigin.protocol) || apiOrigin.username || apiOrigin.password || apiOrigin.search || apiOrigin.hash || apiOrigin.pathname !== "/") throw new Error("INTERNAL_API_ORIGIN must be an HTTP origin without credentials or a path.");
// Enforced since M-085 (it was report-only before). Media and uploads use signed Backblaze B2
// URLs; shop product photos come from the headless WooCommerce site on a matlao.com subdomain.
// Browsers post any violation to /api/csp-report, which logs one csp_violation line.
// Cloudflare injects its Web Analytics beacon on the site; it is allowed so it keeps working.
// Studio's "Use my location" map (M-092) draws free OpenFreeMap tiles: its style, tiles, fonts and
// sprites load from tiles.openfreemap.org, and MapLibre runs its worker from /maplibre/.
// Public media (M-118) is served from a fixed media host (media.matlao.com, covered by *.matlao.com).
// MATLAO_MEDIA_PUBLIC_BASE_URL at build time adds another https origin when the host is elsewhere.
// Site analytics (M-125, M-164): the shared Umami is reached only through Matlao's own routes,
// /stats-script/ for its tracker and /stats-send/ for page views, which pass on nothing of the
// visitor's request. A plain rewrite would forward the sign-in cookie. Its dashboard is not reachable here.
const mediaOrigin = (() => {
  try {
    const url = new URL(process.env.MATLAO_MEDIA_PUBLIC_BASE_URL ?? "");
    return url.protocol === "https:" && !url.username && !url.password ? " " + url.origin : "";
  } catch { return ""; }
})();
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  // flairoc.com: product photos of FLAIROC's connected redirect store (M-145).
  // cetechbpa.com: photos of the CETECH store's products (M-151), direct or through WordPress's picture
  // service, which is limited to that site's folder. *.cetechbpa.com also covers the shared picture store
  // once it has an address there (M-181).
  "img-src 'self' data: blob: https://*.backblazeb2.com https://*.matlao.com https://flairoc.com https://cetechbpa.com https://*.cetechbpa.com https://i0.wp.com/cetechbpa.com/ https://i0.wp.com/staging.cetechbpa.com/ https://tiles.openfreemap.org" + mediaOrigin,
  "media-src 'self' blob: https://*.backblazeb2.com https://*.matlao.com" + mediaOrigin,
  "connect-src 'self' https://*.backblazeb2.com https://cloudflareinsights.com https://tiles.openfreemap.org",
  "worker-src 'self' blob:",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  // Same-origin framing only, for the v10 responsive preview at /views/.
  "frame-ancestors 'self'",
  "form-action 'self'",
  "report-uri /api/csp-report",
].join("; ");
const guestPages = [["/", "home"], ["/explore/", "explore"], ["/shop/", "shop"], ["/shop/bag/", "bag"], ["/people/", "people"], ["/collections/", "collections"]];
// M-229: a visitor's page goes through /first-view/, which asks this server for the same address again, with this
// header, and puts what is seen first in front. Members and moves inside the app never pass there.
const visitor = [
  { type: "cookie" as const, key: "__Host-matlao_session" }, { type: "cookie" as const, key: "matlao_session" },
  { type: "header" as const, key: "rsc" },
];
const firstView = { type: "header" as const, key: "x-matlao-first-view" };
const config: NextConfig = {
  output: "standalone",
  trailingSlash: true,
  skipTrailingSlashRedirect: true,
  images: { unoptimized: true },
  devIndicators: false,
  async redirects() {
    // The made-on-the-server pages below have no address of their own.
    return [{ source: "/first-view", destination: "/", permanent: false }, { source: "/first-view/:path+", destination: "/:path+", permanent: false }, ...guestPages.flatMap(([path, page]) => [`/guest/${page}`, `/guest/${page}/`].map(source => ({ source, destination: path, permanent: false })))];
  },
  async rewrites() {
    return {
      beforeFiles: [
        ...["/", "/explore/", "/shop/", "/shop/bag/", "/shop/product/", "/people/", "/collections/", "/looks/:name/", "/people/:name/"].map(source => ({ source, destination: "/first-view" + source, missing: [...visitor, firstView] })),
        // One opened by a private link has no content in it to put in front.
        { source: "/collection/", destination: "/first-view/collection/", missing: [...visitor, firstView, { type: "query" as const, key: "key" }] },
        // M-175: opening one of these pages without a sign-in gives the page with its content in it.
        // Members, and moves between pages inside the app (which carry the rsc header), keep the ready-made page.
        ...guestPages.flatMap(([path, page]) => (path === "/" ? [path] : [path, path.slice(0, -1)]).map(source => ({
          source, destination: `/guest/${page}/`, missing: visitor,
        }))),
        // Every v10 page goes on staging (M-055). Plans (M-052) and Promote (M-058) are live pages.
        // v10's responsive preview harness is a static page.
        { source: "/views/", destination: "/views/index.html" },
        { source: "/api/:path*", destination: apiOrigin.origin + "/api/:path*" },
        { source: "/stats/script.js", destination: "/stats-script/" },
        { source: "/stats/api/send", destination: "/stats-send/" },
      ],
      afterFiles: [], fallback: [],
    };
  },
  async headers() {
    return [
      { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "X-Frame-Options", value: "SAMEORIGIN" }, { key: "Content-Security-Policy", value: contentSecurityPolicy }, { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(self)" }, { key: "Strict-Transport-Security", value: "max-age=31536000" }] },
      // Fonts and icons rarely change and their names are stable: keep them a week, refresh quietly.
      { source: "/stats/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      ...["/fonts/:path*", "/icons/:path*"].map(source => ({ source, headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] })),
      // The app worker must be re-checked on every visit so a fix reaches installed apps quickly (M-053).
      { source: "/app-sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
      ...["/api/:path*", "/auth-complete/:path*", "/account/:path*", "/studio/:path*", "/library/:path*", "/activity/:path*", "/me/:path*", "/review-queue/:path*", "/admin/:path*", "/moderation/:path*", "/curated-accounts/:path*", "/listings/:path*", "/settings/:path*", "/offerings/:path*", "/saved/:path*", "/explore/:path*", "/profile/:path*", "/post/:path*", "/looks/:path*", "/collection/:path*", "/collections/:path*", "/people/:path*", "/domains/:path*", "/shop/:path*", "/promote/:path*"].map(source => ({ source, headers: [{ key: "Cache-Control", value: "private, no-store" }] })),
    ];
  },
};
export default config;
