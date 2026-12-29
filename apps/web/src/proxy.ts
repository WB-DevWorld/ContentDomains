import { NextResponse, type NextRequest } from "next/server";
import { blockedOnProduction } from "./production-host.ts";
import { shopClosedFor } from "./shop-door.ts";

// Runs only for /views/ and /shop/ (see matcher). On matlao.com and www.matlao.com the preview harness
// answers 404; staging and local builds serve it as before.
// Where the Shop is hidden (M-218) its pages do not exist: an old bookmark gets the same "not available"
// page as any wrong address. /unavailable/ is drawn for each visit, so no shared cache can keep the
// answer and give it to a country that has the Shop.
export async function proxy(request: NextRequest) {
  const hosts = [request.headers.get("host"), request.headers.get("x-forwarded-host"), request.nextUrl.hostname];
  if (blockedOnProduction(request.nextUrl.pathname, ...hosts)) {
    return new NextResponse("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  const { pathname } = request.nextUrl;
  if (/^\/shop(?:\/|$)/i.test(pathname) && await shopClosedFor(request.headers, { apiOrigin: process.env.INTERNAL_API_ORIGIN })) {
    return NextResponse.rewrite(new URL("/unavailable/", request.url), { status: 404 });
  }
  return NextResponse.next();
}

// The rewrites in next.config.ts take capitals too, so /SHOP/ must also come past here.
export const config = { matcher: ["/views", "/views/:path*", "/([sS][hH][oO][pP])", "/([sS][hH][oO][pP])/:path*"] };
