import { getActorId } from "../account/actor.ts";
import {
  marketConfig,
  officialIn,
  productById,
  readMarket,
  permittedProducts,
} from "./catalog.ts";
import {
  nextOrderStage,
  type OrderAction,
  type OrderStage,
} from "../matlao/delivery.ts";

export type OrderLine = {
  id: string;
  title: string;
  quantity: number;
  unitPrice: number;
};
export type ShopOrder = {
  id: string;
  at: number;
  stage: OrderStage;
  lines: OrderLine[];
  goods: number;
  destination: string;
  area: string;
  quote: number | null;
  payments: {
    role: "goods" | "delivery" | "refund";
    amount: number;
    id: string;
  }[];
};
export type ShopState = { cart: Record<string, number>; orders: ShopOrder[] };
export const emptyShop = (): ShopState => ({ cart: {}, orders: [] });
export const shopEvent = "matlao:shop-change";
const key = (owner: string) => "matlao:shop:v1:" + owner;
export function readShop(owner = getActorId()): ShopState {
  try {
    const raw = localStorage.getItem(key(owner));
    if (raw) return JSON.parse(raw) as ShopState;
  } catch {
    /* empty initial view */
  }
  return emptyShop();
}
async function update<T>(change: (s: ShopState) => T): Promise<T> {
  const owner = getActorId();
  function save() {
    if (owner !== getActorId()) throw new Error("The active account changed.");
    const state = readShop(owner),
      result = change(state);
    localStorage.setItem(key(owner), JSON.stringify(state));
    window.dispatchEvent(new Event(shopEvent));
    return result;
  }
  return typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request(key(owner), save)
    : save();
}
export async function adjustItem(id: string, delta: number) {
  return update((state) => {
    const p = productById(id);
    if (
      !p ||
      (delta > 0 &&
        !permittedProducts(readMarket()).some((item) => item.id === id)) ||
      !Number.isInteger(delta)
    )
      throw new Error("This item is unavailable in the selected market.");
    const qty = (state.cart[id] ?? 0) + delta;
    if (qty > p.stock)
      throw new Error("The sample stock limit is " + p.stock + ".");
    if (qty <= 0) delete state.cart[id];
    else state.cart[id] = qty;
  });
}
export function cartLines(cart: Record<string, number>): OrderLine[] {
  return Object.entries(cart).flatMap(([id, quantity]) => {
    const p = productById(id);
    return p && Number.isInteger(quantity) && quantity > 0
      ? [{ id, title: p.title, quantity, unitPrice: p.price }]
      : [];
  });
}
export const lineTotal = (lines: OrderLine[]) =>
  lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
export async function startOrder(
  method: "pickup" | "delivery",
  destination: string,
  area: string,
  cartSnapshot: string,
) {
  return update((state) => {
    if (getActorId() === "guest")
      throw new Error("Choose a preview account before checkout.");
    if (!officialIn(readMarket()))
      throw new Error(
        "The official shop is unavailable in your shopping country.",
      );
    const lines = cartLines(state.cart);
    if (!lines.length || JSON.stringify(lines) !== cartSnapshot)
      throw new Error("Your bag changed. Review it before checking out.");
    if (
      lines.some(
        (l) => !permittedProducts(readMarket()).some((p) => p.id === l.id),
      )
    )
      throw new Error("An item is no longer offered in your market.");
    if (lines.some((l) => l.quantity > productById(l.id)!.stock))
      throw new Error("Stock changed. Update your bag.");
    if (
      method === "delivery" &&
      (!marketConfig().deliveryCountries.includes(destination) || !area)
    )
      throw new Error("Choose an eligible delivery destination.");
    if (method === "pickup" && lines.some((l) => !productById(l.id)?.pickup))
      throw new Error("Pickup is unavailable for this bag.");
    const id = crypto.randomUUID(),
      goods = lineTotal(lines);
    const order: ShopOrder = {
      id,
      at: Date.now(),
      lines,
      goods,
      stage: method === "pickup" ? "pickup" : "awaiting-quote",
      destination: method === "pickup" ? "GH" : destination,
      area: method === "pickup" ? "Osu pickup desk" : area,
      quote: null,
      payments: [{ role: "goods", amount: goods, id: "goods-" + id }],
    };
    state.orders.unshift(order);
    state.cart = {};
    return id;
  });
}
export async function actOnOrder(
  id: string,
  action: OrderAction | "switch-pickup",
) {
  return update((state) => {
    if (getActorId() === "guest")
      throw new Error("Choose the order owner’s account.");
    const order = state.orders.find((o) => o.id === id);
    if (!order) throw new Error("Order unavailable.");
    if (
      action === "switch-pickup" &&
      ["awaiting-quote", "quote-ready", "delivery-due"].includes(order.stage) &&
      order.lines.every((l) => productById(l.id)?.pickup)
    ) {
      order.stage = "pickup";
      order.area = "Osu pickup desk";
      order.quote = null;
      return;
    }
    if (action === "switch-pickup")
      throw new Error("Pickup is unavailable at this stage.");
    const stage = nextOrderStage(order.stage, action);
    if (stage === order.stage)
      throw new Error("The order has already moved to another stage.");
    if (action === "issue-quote") order.quote = order.area === "Osu" ? 18 : 30;
    if (action === "pay-delivery") {
      if (order.quote === null) throw new Error("A quote is required.");
      order.payments.push({
        role: "delivery",
        amount: order.quote,
        id: "delivery-" + order.id,
      });
    }
    if (action === "confirm-refund") {
      const paid = order.payments
        .filter((p) => p.role !== "refund")
        .reduce((s, p) => s + p.amount, 0);
      order.payments.push({
        role: "refund",
        amount: paid,
        id: "refund-" + order.id,
      });
    }
    order.stage = stage;
  });
}
