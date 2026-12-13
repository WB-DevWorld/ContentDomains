import type { NextConfig } from "next";
const mode = process.env.NEXT_PUBLIC_MATLAO_MODE ?? "connected";
if (mode !== "connected") throw new Error("Only the connected build exists. The prototype is in references/prototypes/v10.");
const apiOrigin = new URL(process.env.INTERNAL_API_ORIGIN ?? "http://matlao-api:3001");
if (!["http:", "https:"].includes(apiOrigin.protocol) || apiOrigin.username || apiOrigin.password || apiOrigin.search || apiOrigin.hash || apiOrigin.pathname !== "/") throw new Error("INTERNAL_API_ORIGIN must be an HTTP origin without credentials or a path.");
// Report-only first: confirm on staging that no page reports a violation, then switch the
// header name to Content-Security-Policy. Media and uploads use signed Backblaze B2 URLs.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.backblazeb2.com",
  "media-src 'self' blob: https://*.backblazeb2.com",
  "connect-src 'self' https://*.backblazeb2.com",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  // Same-origin framing only, for the v10 responsive preview at /views/.
  "frame-ancestors 'self'",
  "form-action 'self'",
].join("; ");
const config: NextConfig = {
  output: "standalone",
  trailingSlash: true,
  skipTrailingSlashRedirect: true,
  images: { unoptimized: true },
  devIndicators: false,
  async rewrites() {
    return {
      beforeFiles: [
        // Every v10 page goes on staging (M-055). Plans is live (M-052); Promote arrives with its
        // campaign API and until then opens the unavailable page, not a 404.
        ...["promote"].map(path => ({ source: `/${path}/:path*`, destination: "/unavailable/" })),
        // v10's responsive preview harness is a static page.
        { source: "/views/", destination: "/views/index.html" },
        { source: "/api/:path*", destination: apiOrigin.origin + "/api/:path*" },
      ],
      afterFiles: [], fallback: [],
    };
  },
  async headers() {
    return [
      { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "X-Frame-Options", value: "SAMEORIGIN" }, { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy }, { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" }, { key: "Strict-Transport-Security", value: "max-age=31536000" }] },
      // Fonts and icons rarely change and their names are stable: keep them a week, refresh quietly.
      ...["/fonts/:path*", "/icons/:path*"].map(source => ({ source, headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] })),
      // The app worker must be re-checked on every visit so a fix reaches installed apps quickly (M-053).
      { source: "/app-sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
      ...["/api/:path*", "/auth-complete/:path*", "/account/:path*", "/studio/:path*", "/library/:path*", "/activity/:path*", "/me/:path*", "/review-queue/:path*", "/admin/:path*", "/moderation/:path*", "/curated-accounts/:path*", "/makers/:path*", "/discover-people/:path*", "/listings/:path*", "/settings/:path*", "/offerings/:path*", "/saved/:path*", "/explore/:path*", "/profile/:path*", "/collection/:path*", "/collections/:path*", "/community/:path*", "/domains/:path*", "/shop/:path*"].map(source => ({ source, headers: [{ key: "Cache-Control", value: "private, no-store" }] })),
    ];
  },
};
export default config;
