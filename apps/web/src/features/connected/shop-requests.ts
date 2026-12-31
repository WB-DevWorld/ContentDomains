// Asking the shop for something it doesn't have (M-182), apart from React so tests import it.
import { readNumber } from "./number-box-rules.ts";

export type RequestStatus = "open" | "sourcing" | "available" | "declined";
export type ShopRequest = {
  id: string; productId: string | null; title: string; details: string | null; quantity: number; forBusiness: boolean; area: string | null;
  neededBy: string | null; status: RequestStatus; answer: string | null; askedAt: string; updatedAt: string;
};
export const MAX_REQUEST_QUANTITY = 100_000;
export const REQUEST_STATUS: Record<RequestStatus, string> = { open: "Sent to the shop", sourcing: "The shop is looking for it", available: "You can buy it now", declined: "The shop can’t get it" };
export const isWaiting = (request: Pick<ShopRequest, "status">) => request.status === "open" || request.status === "sourcing";

/** The form, filled in as far as the page that leads to it knows. */
export function requestPath({ productId, title, quantity, business }: { productId?: string; title?: string; quantity?: number; business?: boolean }): string {
  const query = new URLSearchParams();
  if (productId) query.set("product", productId);
  if (title) query.set("title", title.slice(0, 200));
  if (quantity && quantity > 1) query.set("quantity", String(quantity));
  if (business) query.set("business", "1");
  const text = query.toString();
  return "/shop/request/" + (text ? "?" + text : "");
}
/** "1,000" and " 20 " are read as they are meant; "1,5" is refused, never read as 15. Null when it is not a number the shop can take. */
export function readQuantity(typed: string): number | null {
  const { value, issue } = readNumber(typed, { min: 1, max: MAX_REQUEST_QUANTITY });
  return issue ? null : value;
}
/** Why the form can't take this number: it is unclear, or so large that a person should talk to the shop. Empty when it can. */
export function quantityIssue(typed: string): "" | "unclear" | "large" {
  if (readQuantity(typed) !== null) return "";
  const { value, issue } = readNumber(typed, { min: 1 });
  return !issue && value !== null && value > MAX_REQUEST_QUANTITY ? "large" : "unclear";
}
const day = (value: string) => new Date(value.length === 10 ? value + "T00:00:00Z" : value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", ...(value.length === 10 ? { timeZone: "UTC" } : {}) });
/** "20 · for a business · Osu · by 10 Jan 2027". */
export const requestLine = (request: Pick<ShopRequest, "quantity" | "forBusiness" | "area" | "neededBy">) =>
  [request.quantity.toLocaleString("en-GB"), request.forBusiness ? "for a business" : "", request.area ?? "", request.neededBy ? "by " + day(request.neededBy) : ""].filter(Boolean).join(" · ");
export const dayWords = day;
