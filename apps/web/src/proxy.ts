import { NextResponse, type NextRequest } from "next/server";
import { blockedOnProduction } from "./production-host.ts";

// Runs only for /views/ (see matcher). On matlao.com and www.matlao.com the preview harness
// answers 404; staging and local builds serve it as before.
export function proxy(request: NextRequest) {
  const hosts = [request.headers.get("host"), request.headers.get("x-forwarded-host"), request.nextUrl.hostname];
  if (blockedOnProduction(request.nextUrl.pathname, ...hosts)) {
    return new NextResponse("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/views", "/views/:path*"] };
