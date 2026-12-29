// The link a stylist gives to clients (M-202), without React so that tests can load it.
import { profilePath } from "./mode.ts";

/** Their own booking link's key, carried by the page they share. The server alone decides whether it is right. */
const KEY = /^[A-Za-z0-9_-]{16,64}$/;
export const linkKeyOf = (value: string | null | undefined) => value && KEY.test(value) ? value : null;

export function makerPagePath(person: { id: string; displayName: string }, linkKey: string | null): string {
  const path = profilePath(person);
  return linkKey ? path + (path.includes("?") ? "&" : "?") + "book=" + encodeURIComponent(linkKey) : path;
}

/** /book/ for one service: with the seller's own link when the client came by it, and a time when they chose one. */
export function bookPath(offering: { id: string; accountId: string }, { linkKey, at }: { linkKey?: string | null; at?: string } = {}): string {
  const params = new URLSearchParams({ offering: offering.id });
  if (linkKey) { params.set("seller", offering.accountId); params.set("key", linkKey); }
  if (at) params.set("at", at);
  return "/book/?" + params.toString();
}

/** A chosen time in an address, as long as it is still ahead. */
export function chosenTime(value: string | null, now = Date.now()): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{3})?)?Z$/.test(value)) return null;
  const at = new Date(value);
  return at.getTime() > now ? at : null;
}

/** The earliest of all the services' free times. */
export function nextFreeTime(page: { times: Record<string, string[]> } | null): string | null {
  return Object.values(page?.times ?? {}).flat().sort()[0] ?? null;
}

// A client who came by a maker's link and opens a look before booking still came by that link. It is
// kept for this tab only, until the tab is closed.
const stored = (sellerId: string) => "matlao:maker-link:" + sellerId;
export function rememberLinkKey(sellerId: string, linkKey: string) {
  try { sessionStorage.setItem(stored(sellerId), linkKey); } catch { /* storage unavailable: the page's own links still carry it */ }
}
export function rememberedLinkKey(sellerId: string): string | null {
  try { return linkKeyOf(sessionStorage.getItem(stored(sellerId))); } catch { return null; }
}
