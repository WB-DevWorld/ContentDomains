import { ApiError } from "./api.ts";
import type { Bag, Order } from "./shop-catalog";

// What to do when the answer to "Pay now" never came (EA-190). The order may have been placed all the
// same, and Matlao empties the bag when it is. So the member's own bag and orders are read again: a new
// order with these items, gone from the bag, is this one. Asking twice cannot place two orders, because
// the second time there is nothing left in the bag to order.

type Wanted = { productId: string; quantity: number }[];
export type Found = { order: Order } | { order: null; /** The bag was read and still holds the items. */ inBag: boolean };

/** Matlao said nothing clear: the connection was cut, it took too long, or something between answered. */
export const unanswered = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status >= 500 || error.status < 400);
/** Matlao itself refused or failed, so it is not still at work on it. */
const finished = (error: unknown) => error instanceof ApiError && error.details !== undefined;

const same = (lines: { productId?: string; quantity: number }[], wanted: Wanted) => lines.length === wanted.length && wanted.every(item => lines.some(line => line.productId === item.productId && line.quantity === item.quantity));
/** The shop has done its part: there is something to pay with, or nothing more to pay. */
const ready = (order: Order) => order.stage !== "awaiting-payment" || Boolean(order.goodsPaymentUrl || order.momoExpiresAt);

export function placedIn(bag: Bag, known: ReadonlySet<string>, wanted: Wanted): Order | null {
  if (wanted.some(item => bag.lines.some(line => line.productId === item.productId))) return null;
  return bag.orders.find(order => !known.has(order.id) && order.stage !== "cancelled" && same(order.lines, wanted)) ?? null;
}

const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
/** How long to wait before each look; placing an order with a connected shop takes some seconds. */
export const LOOKS = [0, 2000, 4000, 8000];
export async function findPlaced(read: () => Promise<Bag>, known: ReadonlySet<string>, wanted: Wanted, error?: unknown, wait = pause): Promise<Found> {
  let last: Found = { order: null, inBag: false };
  for (const ms of finished(error) ? [0] : LOOKS) {
    if (ms) await wait(ms);
    let bag: Bag;
    // A later look that fails takes nothing back from an order already seen.
    try { bag = await read(); } catch { if (!last.order) last = { order: null, inBag: false }; continue; }
    const order = placedIn(bag, known, wanted);
    if (order && ready(order)) return { order };
    // Placed and then closed by the shop: the items are back, and nothing more is coming.
    const closed = !order && bag.orders.some(one => !known.has(one.id) && one.stage === "cancelled" && same(one.lines, wanted));
    last = order ? { order } : { order: null, inBag: wanted.every(item => bag.lines.some(line => line.productId === item.productId)) };
    if (closed) return last;
  }
  return last;
}
