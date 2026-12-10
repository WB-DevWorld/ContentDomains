import type { NextConfig } from "next";
const mode = process.env.NEXT_PUBLIC_MATLAO_MODE ?? "connected";
if (!["connected", "preview"].includes(mode)) throw new Error("NEXT_PUBLIC_MATLAO_MODE must be connected or preview.");
const preview = mode === "preview";
const apiOrigin = new URL(process.env.INTERNAL_API_ORIGIN ?? "http://matlao-api:3001");
if (!["http:", "https:"].includes(apiOrigin.protocol) || apiOrigin.username || apiOrigin.password || apiOrigin.search || apiOrigin.hash || apiOrigin.pathname !== "/") throw new Error("INTERNAL_API_ORIGIN must be an HTTP origin without credentials or a path.");
const config: NextConfig = {
  output: preview ? "export" : "standalone",
  trailingSlash: true,
  skipTrailingSlashRedirect: !preview,
  images: { unoptimized: true },
  devIndicators: false,
  ...(preview ? {} : {
    async rewrites() {
      return {
        beforeFiles: [
          ...["admin", "discover-people", "listings", "look", "maker", "makers", "plans", "promote"].map(path => ({ source: `/${path}/:path*`, destination: "/unavailable/" })),
          { source: "/views/:path*", destination: "/unavailable/" },
          { source: "/review/:path*", destination: "/unavailable/" },
          { source: "/api/:path*", destination: apiOrigin.origin + "/api/:path*" },
        ],
        afterFiles: [], fallback: [],
      };
    },
    async headers() {
      return [
        { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "X-Frame-Options", value: "DENY" }] },
        ...["/api/:path*", "/auth-complete/:path*", "/account/:path*", "/studio/:path*", "/library/:path*", "/activity/:path*", "/me/:path*", "/review-queue/:path*", "/offerings/:path*", "/saved/:path*", "/explore/:path*", "/profile/:path*", "/collection/:path*", "/collections/:path*", "/community/:path*", "/domains/:path*", "/shop/:path*"].map(source => ({ source, headers: [{ key: "Cache-Control", value: "private, no-store" }] })),
      ];
    },
  }),
};
export default config;
