// What the shop's staff do next with an order (M-185), apart from React so tests import it. The server says
// which task an order has (apps/api/src/shop/shop-work.ts); here are the words, the steps and the button.
import { stationName } from "./shop-delivery.ts";
import type { DueDay } from "./shop-journey.ts";
export type ShopTask = "person" | "momo" | "refund" | "quote" | "send" | "prepare";
export type AdminOrder = {
  id: string; displayName: string; stage: string; task: ShopTask | null; method: string; area: string; lines: { title: string; quantity: number }[]; goods: number; currency: string;
  quote: number | null; quoteExpiresAt: string | null; amountDue: number; refund: number | null; refunded: number; simulated: boolean; note: string | null; createdAt: string; goodsPaidAt: string | null; backend: string; wooOrderId: number | null; orderNumber: string | null;
  phone: string | null; whatsapp: string | null; address: string | null; readyAt: string | null; collectBy: string | null; deliveredAt: string | null; checkingPayment: boolean; paymentRefusal: string | null; payment: string | null; deliveryOption: { code: string; name: string } | null; due?: DueDay | null;
};
export type OrderEvent = { at: string; action: string | null; to: string | null; by: string | null; self: boolean };

export const TASKS: Record<ShopTask | "waiting", string> = { person: "Needs a decision", momo: "MoMo payment to check", refund: "To refund", quote: "Needs a delivery price", send: "To send", prepare: "To pack for pickup", waiting: "Waiting to be collected" };
export const SHOWS = [...Object.keys(TASKS), "all"];

/** Staff pages say times in Ghana's time, wherever they are read. */
export const when = (at: string) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });

/** What the member and the shop both call the order. */
export const orderName = (order: Pick<AdminOrder, "id" | "orderNumber">) => "Order " + (order.orderNumber ? "No. " + order.orderNumber : order.id.slice(0, 8).toUpperCase());

/** The list as it was left: the same kind of order, the same search and the same row. */
export function ordersPath({ show, find }: { show?: string | null; find?: string | null } = {}, at?: string): string {
  const query = new URLSearchParams();
  if (find) query.set("find", find); else if (show && SHOWS.includes(show)) query.set("show", show);
  const text = query.toString();
  return "/admin/shop/" + (text ? "?" + text : "") + (at ? "#order-" + at : "");
}
export function orderPath(id: string, from: { show?: string | null; find?: string | null } = {}): string {
  const list = ordersPath(from).split("?")[1];
  return "/admin/shop/order/?id=" + encodeURIComponent(id) + (list ? "&" + list : "");
}

const STAGE: Record<string, string> = { "awaiting-payment": "Waiting for payment", "awaiting-quote": "Needs a delivery price", "quote-ready": "Delivery price sent", "delivery-due": "Delivery payment due", "quote-expired": "Delivery price ran out", "ready-to-dispatch": "Paid, to send", dispatched: "Sent", pickup: "Paid, to pack", collected: "Collected", "refund-pending": "To refund", refunded: "Refunded", cancelled: "Cancelled", "needs-review": "Needs a decision" };
export const standing = (order: Pick<AdminOrder, "task" | "stage" | "readyAt" | "deliveredAt">) => order.task ? TASKS[order.task] : order.stage === "pickup" ? TASKS.waiting : order.stage === "dispatched" && order.deliveredAt ? "Delivered" : STAGE[order.stage] ?? order.stage;

/** The promised day as staff read it. A parcel that left is not called late: it may have arrived without anybody recording it. */
export const dueWords = ({ due, stage }: Pick<AdminOrder, "due" | "stage">) => !due ? "" : !due.passed ? `Due ${due.words}` : stage === "dispatched" ? `Was due ${due.words}, not recorded as delivered` : `Late: was due ${due.words}`;

export type Step = { label: string; state: "done" | "now" | "later" };
/** The whole way of an order, by name, and where it is on it. */
export function orderSteps(order: AdminOrder): Step[] {
  const [names, at]: [string[], number] = order.stage === "cancelled" ? [["Ordered", ...(order.task ? ["Payment checked"] : []), "Closed"], order.task ? 1 : 2]
    : order.stage === "refund-pending" || order.stage === "refunded" ? [["Ordered", "Paid", "Refunded"], order.stage === "refunded" ? 3 : 2]
      : order.method === "pickup" ? [["Ordered", "Paid", ...(order.stage === "needs-review" ? ["Decision"] : []), "Packed", "Collected"], { "awaiting-payment": 1, "needs-review": 2, pickup: order.readyAt ? 3 : 2, collected: 4 }[order.stage] ?? 2]
        : order.backend === "medusa" ? [["Ordered", "Paid", ...(order.stage === "needs-review" ? ["Decision"] : []), "Sent", "Delivered"], { "awaiting-payment": 1, dispatched: order.deliveredAt ? 4 : 3 }[order.stage] ?? 2]
          : [["Ordered", "Goods paid", ...(order.stage === "needs-review" ? ["Decision"] : []), "Delivery paid", "Sent"], { "awaiting-payment": 1, "ready-to-dispatch": 3, dispatched: 4 }[order.stage] ?? 2];
  return names.map((label, index) => ({ label, state: index < at ? "done" : index === at ? "now" : "later" }));
}

export type Work = {
  /** The heading: what to do, or whom the order waits for. */
  title: string;
  /** What to do and what to look at, in order. */
  how: string[];
  /** The one main action here. effect says what the press does before it is pressed. */
  act?: { action: string; label: string; effect: string; done: string; amount?: true };
  /** Where the work itself is done, when that is not Matlao. */
  open?: "momo" | "order";
};
/** What is known after a press that failed. Only a refusal (4xx) is certain: a lost answer may have been saved. */
export const pressFailed = (status?: number) => status !== undefined && status >= 400 && status < 500 ? "Nothing was changed by this press." : "It is not certain that this was saved. Load this page again and see where the order stands before you press again.";
const byItself = "If the shop records it in ERPNext or Medusa, this page changes by itself within about ten minutes. If you press the button here, record it there too.";

export function orderWork(order: AdminOrder): Work {
  const name = order.displayName; const medusa = order.backend === "medusa"; const system = medusa ? "Medusa" : "WooCommerce";
  // The server refuses to go on with an order that was partly refunded or has no address left.
  const goesOn = medusa && !order.refunded && (order.method === "pickup" || Boolean(order.area));
  const money = (amount: number) => `${order.currency} ${amount.toFixed(2)}`;
  if ((order.stage === "cancelled" || order.stage === "awaiting-payment") && order.task === "person") return { title: "Look for a payment in Paystack", how: [/required inventory|not enough stock/i.test(order.paymentRefusal ?? "") ? `${system} could not place this order: something in it sold out while ${name} was paying.` : `${system} could not place this order: ${order.paymentRefusal}`, "Look in Paystack for a payment for this order. If there is one, refund it there. If there is none, nothing is owed.", ...(order.stage === "awaiting-payment" ? [`${name} was asked not to pay now. If the goods come back in stock and the payment is there, the order comes back here for a decision.`] : []), "It leaves your list by itself 14 days after it was ordered."] };
  switch (order.task) {
    case "momo": return { title: "Check the MoMo payment", open: "momo", how: [`${name} says ${money(order.amountDue)} was sent. Compare it with the MoMo account’s own statement, never with the screenshot alone.`, "Confirm or reject it in Medusa, under MoMo payments. This page follows within five minutes."] };
    case "refund": return order.simulated
      ? { title: "Confirm the practice refund", how: ["This is a practice order. No money moves."], act: { action: "confirm-refund", label: "Confirm refund", effect: "The order is closed as refunded.", done: "Closed as refunded." } }
      : { title: `Refund ${money(order.refund ?? order.amountDue)}`, open: "order", how: [`Make the refund in ${system}, not here.${order.payment === "momo" ? " MoMo money has to be sent by hand first; then record the refund there." : ""}`, `This order closes by itself once ${system} shows the refund.`] };
    case "quote": return { title: "Set the delivery price", how: [`The goods are paid. Say what delivery to ${order.area} costs.`, ...(order.stage === "quote-expired" ? ["The earlier price ran out before it was paid."] : [])], act: { action: "issue-quote", label: "Send the price", amount: true, effect: `${name} is told the price, and accepts and pays it, collects the goods instead, or cancels for a full refund.`, done: `${name} was told the price.` } };
    case "person": return { title: "Decide: send it or refund it", open: "order", how: [order.note ?? "Something about this payment has to be looked at by a person.", `Open the order in ${system} and check that the money is there and the goods are too.`, ...(medusa && order.payment !== "momo" ? ["Look in Paystack too: a colleague may already have refunded this payment there, and Medusa does not know that. If so, don’t continue the order. Have it closed in Medusa."] : []), medusa ? "To refund it, do that in Medusa; this page follows by itself." : "To refund it, do that in WooCommerce, for the goods and for a delivery that was paid by itself. It leaves your list once all of that money has gone back, and not before.", ...(medusa && !goesOn ? [order.refunded > 0 ? "Part of the money went back already, so it can only be refunded in full from here." : "The address was removed with the account, so it can only be refunded."] : [])],
      ...(goesOn ? { act: { action: "resume", label: "It is paid, continue the order", effect: `Matlao asks Medusa again first. ${name} is told that the order goes ahead.`, done: `The order goes ahead, and ${name} was told.` } } : {}) };
    case "send": return { title: "Pack it and send it", how: [...(order.deliveryOption?.code === "delivery-station" ? [`Take it to the ${stationName(order.address || "bus")} for ${order.area}.`] : []), medusa ? byItself : "Give the parcel to the courier first."], act: { action: "dispatch", label: "It has left the shop", effect: `${name} is told that it is on its way. This can’t be taken back.`, done: `Sent. ${name} was told that it is on its way.` } };
    case "prepare": return { title: "Pack it and set it aside", how: ["Put the goods aside with the order number on them.", ...(medusa ? [byItself] : [])], act: { action: "ready", label: "It is ready to collect", effect: `${name} is asked to come to ${order.area}. This can’t be taken back.`, done: `Ready. ${name} was asked to come.` } };
  }
  switch (order.stage) {
    case "pickup": return { title: `Waiting for ${name} to collect it`, how: [`Ask for ${orderName(order)}. Hand it over only to ${name} or somebody they sent.`], act: { action: "collected", label: "It was handed over", effect: "The order is finished. This can’t be taken back.", done: "Handed over. The order is finished." } };
    case "awaiting-payment": return { title: `Waiting for ${name} to pay`, how: ["Nothing to do. Don’t pack anything yet.", "An order that nobody pays closes by itself."] };
    case "quote-ready": case "delivery-due": return { title: `Waiting for ${name}`, how: [`${name} was told that delivery costs ${money(order.quote ?? 0)} and has to pay it. Don’t send anything yet.`] };
    case "dispatched": return order.deliveredAt || !medusa ? { title: "Finished", how: [order.deliveredAt ? "The order has arrived." : "The order was sent."] } : { title: "On its way", how: ["Nothing to do here. It shows as delivered once Medusa says so."] };
    case "collected": return { title: "Finished", how: ["The order was collected."] };
    case "refunded": return { title: "Finished", how: ["The money went back."] };
    case "cancelled": return { title: "Closed", how: [order.note ?? "Nothing has to be sent.", ...(order.checkingPayment ? ["Matlao still looks for a late payment."] : [])] };
    default: return { title: standing(order), how: [] };
  }
}

const EVENTS: Record<string, string> = { "issue-quote": "Delivery price sent", "request-quote": "Asked for a new delivery price", "accept-quote": "Accepted the delivery price", "pay-delivery": "Paid the delivery", "decline-quote": "Cancelled for a refund", "switch-pickup": "Changed to pickup", "confirm-refund": "Refund confirmed", dispatch: "Sent", ready: "Ready to collect", collected: "Handed over", resume: "Continued after a check" };
/** Who did it is said for staff; the member is named, and the rest came from the shop's own system. */
export const eventWords = (event: OrderEvent, member: string) => (event.action && EVENTS[event.action] || STAGE[event.to ?? ""] || "Changed") + ", " + (event.self ? "by itself" : event.by ?? member);

export type Topic = { productId: string | null; status: "open" | "sourcing"; businessPeople: number; quantity: number; needsAnswer: boolean;
  /** The line at purchasing that needs somebody most. missing: how many of what is wanted it closed or deleted. stuck: how many came a day ago or longer and are still waited for. */
  purchasing?: { reference: string; status: string; expectedBy: string | null; refused: boolean; unsure: boolean; missing: number; stuck: number } | null };
export type Answer = "sourcing" | "available" | "declined";
/** What to do about something members ask for, and the answer that then fits. */
export function requestWork(topic: Topic): { now: string; answer: Answer } {
  const at = topic.purchasing?.status; const missing = topic.purchasing?.missing ?? 0; const stuck = topic.purchasing?.stuck ?? 0;
  if (topic.purchasing?.unsure) return { now: "It is ordered, but Matlao can’t tell how many. Look it up in ERPNext and type the number here. Until then nothing more is ordered.", answer: "available" };
  // Everybody who waits gets the same answer, so a part that does not come is not told as "we can't get it".
  if (missing > 0 && missing < topic.quantity) return { now: `Purchasing ${at === "unknown" ? "no longer has" : "closed"} ${missing.toLocaleString("en-GB")} of the ${topic.quantity.toLocaleString("en-GB")} wanted, without goods. Ask them why. Your answer goes to everybody who waits, also for the rest.${stuck > 0 ? ` Another ${stuck.toLocaleString("en-GB")} came more than a day ago: ask again for those only if they were sold to others.` : ""}`, answer: "sourcing" };
  if (at === "unknown") return { now: "Somebody deleted this at purchasing. Ask them why. If it won’t come, tell people the shop can’t get it.", answer: "declined" };
  if (at === "closed") return { now: "Purchasing closed this without goods. Tell them the shop can’t get it.", answer: "declined" };
  if (stuck > 0) return { now: `${stuck.toLocaleString("en-GB")} came more than a day ago, and people still wait. If they can be bought in the shop now, tell them. If they are not in the shop yet, put them there. If they were sold to others, ask for them again.`, answer: "available" };
  if (topic.purchasing?.refused) return { now: "Matlao asks again every hour. If this stays, ask purchasing why, or tell people the shop can’t get it.", answer: "sourcing" };
  if (topic.needsAnswer && (at === "arrived" || at === "in_stock" || at === "told")) return { now: "The goods are here. Tell them once it can be bought in the shop.", answer: "available" };
  if (topic.needsAnswer) return { now: topic.businessPeople > 0 && topic.productId ? "A business asks about a price or a larger number. Read it and answer." : "Read it and answer.", answer: "sourcing" };
  if (topic.status === "sourcing") return { now: topic.purchasing ? "Nothing to do until the goods come." : "You are looking for it. Answer again when it can be bought, or when you can’t get it.", answer: "available" };
  return { now: "Nothing to do. Matlao tells them by itself when enough is in stock.", answer: "sourcing" };
}
/** A mistyped number cannot be taken back, so one that is not what people wait for is asked about once more. */
export const numberDoubt = (typed: number, wanted: number) => typed === wanted ? null : `You typed ${typed.toLocaleString("en-GB")}, and people wait for ${wanted.toLocaleString("en-GB")}. That can be right, but it can’t be changed afterwards. Does ERPNext show ${typed.toLocaleString("en-GB")}?`;
export const ANSWER_EFFECT: Record<Answer, string> = {
  sourcing: "They are told that the shop is looking for it, and purchasing can order it. They keep waiting.",
  available: "They are told that they can buy it now, and stop waiting.",
  declined: "They are told your reason, and stop waiting.",
};
