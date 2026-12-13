// Admin > Limits (M-065). The shape the API returns from GET /api/admin/limits and
// accepts at PUT /api/admin/limits/settings. Members never receive these numbers.
export type LimitAction = "post" | "comment" | "report" | "enquiry" | "reply" | "follow" | "upload" | "offering" | "reaction"
  | "place_request" | "collection" | "draft" | "review" | "push_device" | "checkout";
export type LimitPeriod = "minute" | "hour" | "day";
export type WindowLimits = Record<LimitPeriod, number | null>;
export type WriteLimitSettings = {
  newAccountHours: number;
  aiArticlesPerDay: number | null;
  standard: Record<LimitAction, WindowLimits>;
  newAccount: Record<LimitAction, WindowLimits>;
};

export const LIMIT_PERIODS: LimitPeriod[] = ["minute", "hour", "day"];
export const LIMIT_ACTIONS: [LimitAction, string][] = [
  ["post", "Posts"],
  ["comment", "Comments and replies"],
  ["report", "Reports"],
  ["enquiry", "New enquiries"],
  ["reply", "Enquiry messages"],
  ["follow", "Follows"],
  ["upload", "Uploads"],
  ["offering", "New products and services"],
  ["reaction", "Likes and saves"],
  ["place_request", "Requests for a new area"],
  ["collection", "New collections"],
  ["draft", "Studio draft saves"],
  ["review", "Reviews and review replies"],
  ["push_device", "Turning on notifications"],
  ["checkout", "Plan and shop checkouts"],
];

/** An empty box is no limit; anything else is a whole number the server checks again. */
export function parseLimitInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? Math.trunc(number) : null;
}
