// The bag's delivery choices and what each one needs (M-151), apart from React so tests import them.
import { isGhanaPhone } from "./shop-helpers.ts";

export type DeliveryKind = "same-day" | "next-day" | "station" | "delivery" | "pickup";
export type DeliveryChoice = { code: string; kind: DeliveryKind; method: "delivery" | "pickup"; title: string; description: string; price: number };
/** goods is what the shop charges for the items; null when it did not say. */
export type CheckoutOptions = { options: DeliveryChoice[]; momo: boolean; goods?: number | null };
export type DeliveryDetails = { area: string; address: string; town: string; station: string; phone: string };
export const NO_DETAILS: DeliveryDetails = { area: "", address: "", town: "", station: "", phone: "" };

/**
 * The address of the choices for exactly this bag. The bag is part of it, so any change of item or
 * number asks for the prices again (delivery is free from an amount the shop decides).
 */
export function checkoutOptionsPath(seller: string, lines: { productId: string; quantity: number }[]): string {
  let hash = 5381;
  for (const char of lines.map(line => `${line.productId}*${line.quantity}`).sort().join("|")) hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0;
  return `/api/shop/checkout-options?seller=${encodeURIComponent(seller)}&bag=${lines.length}-${hash.toString(36)}`;
}

/** The first thing still missing, in words; empty when the order can go ahead. */
export function missingDetail(choice: DeliveryChoice | undefined, details: DeliveryDetails, areas: string[]): string {
  if (!choice) return "Choose how to receive your order.";
  const phoned = isGhanaPhone(details.phone);
  if (choice.kind === "pickup") return !details.phone.trim() || phoned ? "" : "Check the WhatsApp number, or leave it empty.";
  if (choice.kind === "station") return details.town.trim().length < 2 ? "Enter the town the goods are going to." : details.station.trim().length < 3 ? "Enter the Accra bus station." : phoned ? "" : "Enter a Ghana phone number the station can call.";
  return !areas.includes(details.area) ? "Choose your area." : details.address.trim().length < 5 ? "Enter your street and house number, or a landmark." : phoned ? "" : "Enter a Ghana phone number the courier can call.";
}

/** What checkout sends for a choice: only the details that choice uses. */
export function deliveryBody(choice: DeliveryChoice, details: DeliveryDetails, total?: number) {
  const base = { method: choice.method, country: "GH", deliveryOption: choice.code, deliveryPrice: choice.price, ...(total === undefined ? {} : { total }), accept: true };
  if (choice.kind === "pickup") return { ...base, area: "", ...(details.phone.trim() ? { phone: details.phone } : {}) };
  if (choice.kind === "station") return { ...base, area: details.town.trim(), address: details.station.trim(), phone: details.phone };
  return { ...base, area: details.area, address: details.address.trim(), phone: details.phone };
}

type Placed = { method: "pickup" | "delivery"; area: string; address?: string | null; phone?: string | null; deliveryOption?: { code: string; name: string } | null };
/** Start from the last order, so a repeat order needs no retyping. */
export function detailsFrom(orders: Placed[]): { choice: string; details: DeliveryDetails } {
  const details = { ...NO_DETAILS };
  for (const order of orders) {
    details.phone ||= order.phone ?? "";
    if (order.method !== "delivery" || !order.address) continue;
    if (order.deliveryOption?.code === "delivery-station") { if (!details.town) { details.town = order.area; details.station = order.address; } }
    else if (!details.area) { details.area = order.area; details.address = order.address; }
  }
  return { choice: orders.find(order => order.deliveryOption)?.deliveryOption?.code ?? "", details };
}

/** Where an order goes and who gets a call, on its card. */
export function placeLine(order: Placed): string {
  const station = order.deliveryOption?.code === "delivery-station";
  const place = [order.address && (station ? `${order.address} station` : order.address), order.area].filter(Boolean).join(station ? " to " : ", ");
  return place + (order.phone ? ` · ${order.method === "pickup" ? "WhatsApp" : station ? "The station calls" : "Courier calls"} ${order.phone}` : "");
}
