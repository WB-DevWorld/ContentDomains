import { trackerResponse } from "@/features/analytics/site-stats";

// GET /stats/script.js (rewritten here in next.config.ts): Umami's tracker, fetched by this
// server from the shared Umami (M-164). A plain rewrite would pass the visitor's request on,
// sign-in cookie included; this route sends nothing of the visitor's: no cookie, no
// authorization, no address, no browser details.
export const dynamic = "force-dynamic";
export function GET() {
  return trackerResponse();
}
