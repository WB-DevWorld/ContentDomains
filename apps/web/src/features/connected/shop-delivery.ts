// The bag's delivery choices and what each one needs (M-151), apart from React so tests import them.
import { isGhanaPhone } from "./shop-helpers.ts";
import { looksLikeWhatsapp } from "./whatsapp.ts";

export type DeliveryKind = "same-day" | "next-day" | "station" | "delivery" | "pickup";
export type DeliveryChoice = { code: string; kind: DeliveryKind; method: "delivery" | "pickup"; title: string; description: string; price: number; /** Coming days without this delivery, in a sentence. */ notice?: string; /** The day it arrives if paid for now, and that in a sentence. */ day?: string | null; arrives?: string };
/** goods is what the shop charges for the items; null when it did not say. */
export type CheckoutOptions = { options: DeliveryChoice[]; momo: boolean; goods?: number | null; lines?: { productId: string; quantity: number; amount: number }[] | null; /** M-184: what can only be collected, which makes the order a pickup. */ pickupOnly?: string[] };

/**
 * M-158: what a bag line costs. The shop's own amount wins over the number times the listed price,
 * so the lines add up to the total; each is null when that amount does not share out evenly.
 */
export function linePrice(offer: CheckoutOptions | null, line: { productId: string; quantity: number; unitPrice: number }): { amount: number; each: number | null } {
  const priced = offer?.lines?.find(l => l.productId === line.productId && l.quantity === line.quantity);
  if (!priced) return { amount: line.quantity * line.unitPrice, each: line.unitPrice };
  const minor = Math.round(priced.amount * 100);
  return { amount: priced.amount, each: minor % line.quantity === 0 ? minor / line.quantity / 100 : null };
}
export type DeliveryDetails = { area: string; address: string; town: string; station: string; phone: string; /** M-178: besides the courier's or station's number; a pickup's phone already is one. */ whatsapp?: string; keepWhatsapp?: boolean };
export const NO_DETAILS: DeliveryDetails = { area: "", address: "", town: "", station: "", phone: "" };

/** "A", "A and B", "A, B and C". */
export const inWords = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names.join("");

/**
 * M-158: what to say when something in the bag has left the shop: the shop refused it, or priced the
 * bag without it because its list was read again meanwhile. Empty when everything is still sold.
 */
export function soldNoLonger(read: { data: CheckoutOptions | null; error: string }, lines: { productId: string; title: string }[]): string {
  if (/no longer sold here/.test(read.error)) return read.error;
  const priced = read.data?.lines;
  const names = priced ? lines.filter(line => !priced.some(l => l.productId === line.productId)).map(line => line.title) : [];
  return names.length ? `${inWords(names)} ${names.length > 1 ? "are" : "is"} no longer sold here. You can still buy the rest of your bag.` : "";
}

/**
 * The address of the choices for exactly this bag. The bag is part of it, so any change of item or
 * number asks for the prices again (delivery is free from an amount the shop decides).
 */
export function checkoutOptionsPath(seller: string, lines: { productId: string; quantity: number }[]): string {
  let hash = 5381;
  for (const char of lines.map(line => `${line.productId}*${line.quantity}`).sort().join("|")) hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0;
  return `/api/shop/checkout-options?seller=${encodeURIComponent(seller)}&bag=${lines.length}-${hash.toString(36)}`;
}

/** M-243: an address the member chose to keep. A bus station is another kind of place than a street, so each is offered only for its own way of delivery. */
export type PlaceKind = "address" | "station";
export type SavedPlace = { id: string; kind: PlaceKind; name: string; area: string; address: string; phone: string; usual: boolean };
/** What the draft holds when the member wants none of the saved ones. */
export const ANOTHER_PLACE = "another";
export const placeKind = (choice: DeliveryChoice | undefined): PlaceKind | null => !choice || choice.kind === "pickup" ? null : choice.kind === "station" ? "station" : "address";
/** A saved address in an area the shop has stopped delivering to stays in the list, but cannot be ordered to. */
export const isServed = (place: SavedPlace, areas: string[]) => place.kind === "station" || areas.includes(place.area);
export const placeWords = (place: SavedPlace) => place.kind === "station" ? `${stationName(place.address)} to ${place.area}` : `${place.address}, ${place.area}`;
/** What a saved address fills in. */
export const placeDetails = (place: SavedPlace): Partial<DeliveryDetails> => ({ ...(place.kind === "station" ? { town: place.area, station: place.address } : { area: place.area, address: place.address }), phone: place.phone });

/**
 * M-243: which saved address this order goes to. Only the one the member picked, or marked as their usual
 * one, is ever filled in; with others the member is asked, and never given simply the newest. One that was
 * picked and is gone is asked for again, not replaced.
 */
export function whereTo(choice: DeliveryChoice | undefined, places: SavedPlace[], picked: string, areas: string[]): { list: SavedPlace[]; place: SavedPlace | null; missing: MissingPart | null; /** The one in use was removed, so nothing is filled in from an earlier order. */ gone: boolean } {
  const list = places.filter(place => place.kind === placeKind(choice));
  const gone = placeKind(choice) !== null && picked !== "" && picked !== ANOTHER_PLACE && !places.some(place => place.id === picked);
  if (!list.length || picked === ANOTHER_PLACE) return { list, place: null, missing: null, gone };
  const forOtherWay = places.some(place => place.id === picked && place.kind !== placeKind(choice));
  const place = list.find(item => item.id === picked) ?? (!picked || forOtherWay ? list.find(item => item.usual && isServed(item, areas)) : undefined) ?? null;
  if (!place) return { list, place, missing: { field: "place", text: "Choose where it should go." }, gone };
  return { list, place, missing: isServed(place, areas) ? null : { field: "place", text: `We don’t deliver to ${place.area} any more. Choose another address, or another way to get it.` }, gone };
}

export type MissingPart = { field: "choice" | "place" | "place-name" | Exclude<keyof DeliveryDetails, "keepWhatsapp">; text: string };
/** The first thing still missing: which field, and what to do about it. Null when delivery is settled. */
export function missingPart(choice: DeliveryChoice | undefined, details: DeliveryDetails, areas: string[]): MissingPart | null {
  if (!choice) return { field: "choice", text: "Choose how to receive your order." };
  const phoned = isGhanaPhone(details.phone);
  const phone = (text: string): MissingPart | null => !phoned ? { field: "phone", text } : choice.kind !== "pickup" && details.whatsapp?.trim() && !looksLikeWhatsapp(details.whatsapp) ? { field: "whatsapp", text: "Check the WhatsApp number, or leave it empty." } : null;
  if (choice.kind === "pickup") return details.phone.trim() ? phone("Check the WhatsApp number, or leave it empty.") : null;
  if (choice.kind === "station") {
    if (details.town.trim().length < 2) return { field: "town", text: "Enter the town the goods are going to." };
    if (details.station.trim().length < 3) return { field: "station", text: "Enter the Accra bus station." };
    return phone("Enter a Ghana phone number the station can call.");
  }
  if (!areas.includes(details.area)) return { field: "area", text: "Choose your area." };
  if (details.address.trim().length < 5) return { field: "address", text: "Enter your street and house number, or a landmark." };
  return phone("Enter a Ghana phone number the courier can call.");
}

/** Checkout is three small steps on one page; the address carries the step, so Back works (M-151). */
export type CheckoutStep = "bag" | "delivery" | "pay";
export const CHECKOUT_STEPS: { step: CheckoutStep; label: string; title: string }[] = [
  { step: "bag", label: "Bag", title: "Your bag" },
  { step: "delivery", label: "Delivery", title: "How do you want to get it?" },
  { step: "pay", label: "Pay", title: "Check and pay" },
];
export function stepFromSearch(search: string): CheckoutStep {
  const step = new URLSearchParams(search).get("step");
  return step === "delivery" || step === "pay" ? step : "bag";
}
/** `from` names the shop being paid when the bag holds several, so a refresh never switches to another one. */
export const stepPath = (step: CheckoutStep, from = "") => {
  const query = new URLSearchParams({ ...(step === "bag" ? {} : { step }), ...(from ? { from } : {}) }).toString();
  return "/shop/bag/" + (query ? "?" + query : "");
};
export const sellerFromSearch = (search: string) => new URLSearchParams(search).get("from") ?? "";
/**
 * Where the page really is: an unsettled delivery comes before paying, whatever the address says.
 * The page then takes this as its step, so filling in the last detail never moves the member on by itself.
 */
export function openStep(asked: CheckoutStep, settled: boolean): CheckoutStep {
  return asked === "pay" && !settled ? "delivery" : asked;
}

/** What checkout sends for a choice: only the details that choice uses. */
export function deliveryBody(choice: DeliveryChoice, details: DeliveryDetails, total?: number) {
  const base = { method: choice.method, country: "GH", deliveryOption: choice.code, deliveryPrice: choice.price, ...(choice.day ? { deliveryDay: choice.day } : {}), ...(total === undefined ? {} : { total }), accept: true };
  const keep = details.keepWhatsapp ? { saveWhatsapp: true } : {};
  const whatsapp = details.whatsapp?.trim() ? { whatsapp: details.whatsapp.trim(), ...keep } : {};
  if (choice.kind === "pickup") return { ...base, area: "", ...(details.phone.trim() ? { phone: details.phone, ...keep } : {}) };
  if (choice.kind === "station") return { ...base, area: details.town.trim(), address: details.station.trim(), phone: details.phone, ...whatsapp };
  return { ...base, area: details.area, address: details.address.trim(), phone: details.phone, ...whatsapp };
}

/**
 * Paystack's page for an order just placed, when it asks for exactly the total the member agreed to.
 * Otherwise null: the order's own page then shows the shop's figures before any payment.
 */
export function payNow(order: { payment?: string | null; backend?: string; stage: string; goodsPaymentUrl?: string | null; amountDue?: number | null }, agreed: number): string | null {
  if (order.payment === "momo" || order.backend !== "medusa" || order.stage !== "awaiting-payment" || !order.goodsPaymentUrl?.startsWith("https://")) return null;
  return typeof order.amountDue === "number" && Math.abs(order.amountDue - agreed) < 0.005 ? order.goodsPaymentUrl : null;
}

type Placed = { method: "pickup" | "delivery"; area: string; address?: string | null; phone?: string | null; whatsapp?: string | null; deliveryOption?: { code: string; name: string } | null };
/** Start from the last order, so a repeat order needs no retyping. */
export function detailsFrom(orders: Placed[]): { choice: string; details: DeliveryDetails } {
  const details = { ...NO_DETAILS };
  for (const order of orders) {
    details.phone ||= order.phone ?? "";
    if (order.whatsapp) details.whatsapp ||= "+" + order.whatsapp;
    if (order.method !== "delivery" || !order.address) continue;
    if (order.deliveryOption?.code === "delivery-station") { if (!details.town) { details.town = order.area; details.station = order.address; } }
    else if (!details.area) { details.area = order.area; details.address = order.address; }
  }
  return { choice: orders.find(order => order.deliveryOption)?.deliveryOption?.code ?? "", details };
}

/** M-178: the member's saved WhatsApp number fills in the courier's number too, when no order gave one. The account's number is newer than an old order's. */
export function withSavedWhatsapp(details: DeliveryDetails, saved: string | null | undefined): DeliveryDetails {
  if (!saved) return details;
  return { ...details, whatsapp: "+" + saved, phone: details.phone || (isGhanaPhone("+" + saved) ? "+" + saved : "") };
}

/** "Circle station". A name that already says so, as in "VIP Station" or "VIP station, Circle", stays as it was typed. */
export function stationName(name: string): string {
  const typed = name.trim();
  return /\bstation\s*([.,]|$)/i.test(typed) ? typed : typed + " station";
}

/** Where an order goes and who gets a call, on its card. */
export function placeLine(order: Placed): string {
  const station = order.deliveryOption?.code === "delivery-station";
  const place = [order.address && (station ? stationName(order.address) : order.address), order.area].filter(Boolean).join(station ? " to " : ", ");
  return place + (order.phone ? ` · ${order.method === "pickup" ? "WhatsApp" : station ? "The station calls" : "Courier calls"} ${order.phone}` : "") + (order.whatsapp ? ` · WhatsApp +${order.whatsapp}` : "");
}
