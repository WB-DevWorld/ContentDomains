import { isMarkOf, markOf } from "./member-mark.ts";
import type { DeliveryDetails } from "./shop-delivery.ts";

// What a member typed for delivery and the way they chose (EA-111), kept in this tab only, so a
// refresh in the middle of checkout does not lose it. How they pay is not kept. Only what was typed is
// here: the page fills the rest from the last order, as before.
export type DeliveryDraft = { picked: string; details: Partial<DeliveryDetails>; /** M-243: the saved address they picked, by its ID only, or ANOTHER_PLACE. */ place?: string };
export const NO_DRAFT: DeliveryDraft = { picked: "", details: {} };
const KEY = "matlao:delivery";
/** As long as the fields on the page allow (DeliveryFields). */
const LONGEST = { area: 120, address: 200, town: 120, station: 150, phone: 20, whatsapp: 40 } as const;
const CODE = /^[A-Za-z0-9_-]{1,60}$/;

/** The draft of this member (`owner`), checked. Null when there is none, or it is somebody else's. */
export function readDelivery(owner: string): DeliveryDraft | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { who?: unknown; picked?: unknown; details?: unknown } | null;
    if (!kept || !isMarkOf(kept.who, owner)) return null;
    const from = (kept.details && typeof kept.details === "object" ? kept.details : {}) as Record<string, unknown>;
    const details: Partial<DeliveryDetails> = {};
    for (const field of Object.keys(LONGEST) as (keyof typeof LONGEST)[]) {
      const value = from[field];
      if (typeof value === "string" && value.length <= LONGEST[field]) details[field] = value;
    }
    // The tick is a permission: only the member's own tick comes back, never anything like it.
    if (from.keepWhatsapp === true) details.keepWhatsapp = true;
    // Whether the shop still offers this way is decided by the page, from the shop's own list.
    const place = (kept as { place?: unknown }).place;
    return { ...(typeof place === "string" && CODE.test(place) ? { place } : {}), picked: typeof kept.picked === "string" && CODE.test(kept.picked) ? kept.picked : "", details };
  } catch { return null; }
}
export function keepDelivery(owner: string, draft: DeliveryDraft) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ who: markOf(owner), ...draft })); } catch { /* A full or blocked store only means that a refresh starts from the last order. */ }
}
/** Once the order is placed, on signing out, and when another member signs in. */
export function clearDelivery() { try { sessionStorage.removeItem(KEY); } catch { /* nothing to clear */ } }
