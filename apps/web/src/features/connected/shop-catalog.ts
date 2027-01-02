"use client";
import type { SavedPlace } from "./shop-delivery";
import type { PriceStep } from "./shop-steps";
import { useShopShown } from "./use-shop-shown";
import { useSyncExternalStore } from "react";
import { SHOP_PATH } from "./page-paths";
import { useResource } from "./resource";
import type { Fact } from "./shop-facts";
import type { DueDay } from "./shop-journey";
import type { ShopOption, ShopVariation } from "./shop-helpers";

// What the shop's pages and the shop cards elsewhere share: product types, prices, the catalogue read
// and the shopping country. Kept apart from Shop.tsx so the feed, Explore and a post do not download
// the whole shop with its bag and checkout (M-175).
/** M-181: sizes are smaller copies of the same picture, smallest first. */
export type ShopPicture = { src: string; alt: string; sizes?: { src: string; width: number }[] };
export type ShopLink = { title: string; url: string; kind?: string };
export type Product = {
  id: string; title: string; description: string; category: string; price: number; currency: string; stock: number; image: string | null; pickup: boolean; sample: boolean;
  /** M-075 detail fields; optional so an older API answer still renders. */
  images?: ShopPicture[]; details?: string; sku?: string | null; attributes?: Fact[]; categories?: string[]; createdAt?: string | null;
  /** M-181: manuals, other documents and videos, on the product's own page only. */
  documents?: ShopLink[]; videos?: ShopLink[];
  /** M-161: the price before a sale, and what one of it is when that is not one piece. On a variable product each version has its own. */
  was?: number; unit?: string;
  /** M-183: what one costs when several are bought. */
  steps?: PriceStep[];
  /** M-184: a wholesale price is given on asking from this number; collected only; not sold before asking. */
  wholesaleFrom?: number; pickupOnly?: true; askFirst?: true;
  /** M-077: a variable product; price is then its lowest buyable price, shown as "From". */
  variable?: boolean; variationAttributes?: ShopOption[]; variations?: ShopVariation[];
  /**
   * M-117: the connected store it comes from and, for a Medusa store, the ERPNext company
   * whose goods these are. In redirect mode it is bought on the store's own site.
   */
  store?: { key: string; label: string; mode: "sell" | "redirect" }; company?: string; companyName?: string;
  /** M-157: who sells it, sent while the shop names sellers; and false when nobody sells it in the currency shown. */
  seller?: { code: string; name: string }; canBuy?: false;
};
/**
 * Who sells a product, for the card label; empty for Matlao's own shop. M-124: the connected
 * store, never the company that supplied it, because the store's seller company sells every
 * order (ERPNext ADR-0011). companyName stays as a fallback for an older API answer.
 * M-157: while the shop names sellers, the seller company itself; nobody when nobody sells it in this currency.
 */
export const sellerName = (product: Pick<Product, "store" | "companyName" | "seller" | "canBuy">) => product.canBuy === false ? product.seller?.name ?? "" : product.seller?.name ?? product.store?.label ?? product.companyName ?? "";
/** M-117: "Buy on …" goes through Matlao's counted redirect to the product's stored page. */
export function storeHref(id: string, src: "shop" | "feed" | "explore" | "post") {
  return `/api/out/store/${encodeURIComponent(id)}?src=${src}`;
}
export type External = { id: string; category: string; title: string; url: string };
export type Catalog = {
  settings: { officialEnabled: boolean; officialCountries: string[]; deliveryCountries: string[]; pickupEnabled: boolean; pickupDesk: string; externalEnabled: boolean; externalCountries: string[]; externalCategories: string[]; externalProducts: External[]; domains: string[]; countries: Record<string, string>;
    /** M-087: delivery quote validity in hours, and the feed group's spacing in posts (0 = off). */
    quoteValidityHours?: number; feedGroupEvery?: number;
    /** M-143: the areas a connected store delivers to; empty means pickup only. */
    deliveryAreas?: string[];
    /** M-157: shoppers may see the shop in US dollars, and products name their seller. */
    dollarsEnabled?: boolean };
  products: Product[]; /** M-224: sold out, sent apart so that only the shelf shows them. */ soldOut?: Product[]; source: "woocommerce" | "stores" | "sample" | "none"; reason: string | null; payments: { simulated: boolean; mode: string };
  /** M-075: every category on offer, unfiltered, so the chips stay put while filtering. */
  categories?: string[];
};
export type Line = { productId: string; title: string; quantity: number; unitPrice: number; available: boolean; stock: number; pickup: boolean; options?: string; pageId?: string | null; seller?: { group: string; label: string };
  /** M-157: the price's currency, and the seller by name while the shop names sellers. */
  currency?: string; soldBy?: string; /** M-184: the shop has to be asked first. */ askFirst?: true };
type Stage = "awaiting-payment" | "awaiting-quote" | "quote-ready" | "delivery-due" | "quote-expired" | "ready-to-dispatch" | "dispatched" | "pickup" | "collected" | "refund-pending" | "refunded" | "cancelled" | "needs-review";
export type Order = { id: string; stage: Stage; method: "pickup" | "delivery"; country: string; area: string; lines: { productId?: string; title: string; quantity: number; unitPrice: number; amount?: number; options?: string; soldBy?: string }[]; goods: number; currency: string; simulated: boolean; goodsPaymentUrl: string | null; goodsPaidAt?: string | null; momoExpiresAt?: string | null; quote: number | null; quoteExpiresAt?: string | null; deliveryPaymentUrl: string | null; deliveryPaidAt: string | null; refund: number | null; note: string | null; createdAt: string;
  /** M-117: a connected Medusa store prices delivery before payment; goods and delivery are paid together. */
  backend?: "woocommerce" | "medusa"; amountDue?: number;
  /** M-124: Medusa's order number once the order is placed; the number on the shop's own records. */
  orderNumber?: string | null;
  /** M-143: the courier's phone number and address, and what the shop has confirmed since payment. */
  phone?: string | null; whatsapp?: string | null; address?: string | null; readyAt?: string | null; /** M-184: YYYY-MM-DD. */ collectBy?: string | null; deliveredAt?: string | null; refunded?: number;
  /** M-143: closed unpaid, but a late payment is still being looked for. */
  checkingPayment?: boolean;
  /** M-224: nothing is paid yet and the member may still cancel, and how an unpaid order ended (its items are back in the bag). */
  canCancel?: boolean; closedBecause?: "you" | "unpaid" | null;
  /** M-151: the delivery choice, how it is paid, and when the MoMo proof was sent. */
  deliveryOption?: { code: string; name: string } | null; /** The promised day while paid goods are still to come. */ due?: DueDay | null; payment?: "paystack" | "momo" | null; momoSubmittedAt?: string | null };
export type Bag = { lines: Line[]; total: number; orders: Order[]; /** M-243. */ places?: SavedPlace[] };

const stages: Record<Stage, string> = {
  "awaiting-payment": "Waiting for payment",
  "awaiting-quote": "Waiting for delivery quote",
  "quote-ready": "Delivery quote ready",
  "delivery-due": "Delivery payment due",
  "quote-expired": "Delivery quote expired",
  "ready-to-dispatch": "Paid · being prepared for delivery",
  dispatched: "Dispatched",
  // Paid is not the same as ready: the shop still has to pack the order (owner, 18 Dec).
  pickup: "Paid · being prepared for pickup",
  collected: "Collected",
  "refund-pending": "Cancelled · refund pending",
  refunded: "Cancelled · refunded",
  cancelled: "Cancelled",
  "needs-review": "Being checked by the shop",
};
/** M-143: a stage in words, with what the shop has confirmed: ready to collect, or delivered. */
export function stageText(order: Pick<Order, "stage" | "readyAt" | "deliveredAt" | "payment" | "momoSubmittedAt" | "checkingPayment">) {
  if (order.stage === "awaiting-payment" && order.checkingPayment) return "Not placed · being checked";
  if (order.stage === "awaiting-payment" && order.payment === "momo") return order.momoSubmittedAt ? "MoMo payment being checked" : "Waiting for your MoMo payment";
  if (order.stage === "pickup" && order.readyAt) return "Ready to collect";
  if (order.stage === "dispatched" && order.deliveredAt) return "Delivered";
  return stages[order.stage];
}
/** Whole amounts stay short; cents always show both digits ("GHS 1,250.50"). A connected store may price in another currency (FLAIROC: USD, M-145). */
export const money = (total: number, currency = "GHS") => (/^[A-Z]{3}$/.test(currency) ? currency : "GHS") + " " + total.toLocaleString("en-GH", { minimumFractionDigits: Number.isInteger(total) ? 0 : 2, maximumFractionDigits: 2 });
/** A card's price: "From GHS 650" for a variable product (M-077), the price otherwise, in the product's own currency. */
export const productPrice = (product: Pick<Product, "price" | "variable"> & { currency?: string }) => (product.variable ? "From " : "") + money(product.price, product.currency);

// The shopping country is a browsing preference on this device, as in v10.
const MARKET_KEY = "matlao:shopping-country";
const MARKET_EVENT = "matlao:shopping-country";
function subscribe(refresh: () => void) { window.addEventListener(MARKET_EVENT, refresh); window.addEventListener("storage", refresh); return () => { window.removeEventListener(MARKET_EVENT, refresh); window.removeEventListener("storage", refresh); }; }
export function useMarket() { return useSyncExternalStore(subscribe, () => { try { return localStorage.getItem(MARKET_KEY) || "GH"; } catch { return "GH"; } }, () => "GH"); }
export function writeMarket(country: string) { try { localStorage.setItem(MARKET_KEY, country); } catch { /* preference only */ } window.dispatchEvent(new Event(MARKET_EVENT)); }

/** Nothing is asked, and nothing kept is shown, where the Shop is hidden (M-218). */
export function useCatalog() { return useResource<Catalog>(useShopShown() === "off" ? null : SHOP_PATH, "shop"); }
export function permitted(catalog: Catalog | null | undefined, market: string, domain = "Hair") {
  if (!catalog || !catalog.settings.officialEnabled || !catalog.settings.officialCountries.includes(market) || !catalog.settings.domains.includes(domain)) return [];
  return catalog.products;
}
/** M-224: the sold-out products of the same shelf, shown after everything that can be bought. */
export const soldOutFor = (catalog: Catalog | null | undefined, market: string) => catalog?.soldOut?.length && permitted({ ...catalog, products: catalog.soldOut }, market) || [];
export function externalFor(catalog: Catalog | null | undefined, market: string, domain = "Hair") {
  if (!catalog) return [];
  const s = catalog.settings;
  if (!s.externalEnabled || !s.externalCountries.includes(market) || !s.domains.includes(domain)) return [];
  return s.externalProducts.filter(p => s.externalCategories.includes(p.category));
}

/** M-073: FLAIROC links go through Matlao's counted redirect to the exact stored address. */
/** Brings a bag confirmation into view above the fixed install bar and bottom navigation. */
export function revealToast(element: HTMLElement | null) {
  if (!element || typeof element.scrollIntoView !== "function") return;
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const behavior: ScrollBehavior = reduce ? "auto" : "smooth";
  element.scrollIntoView({ block: "nearest", behavior });
  // The install card and the phone tab bar are fixed over the bottom of the page, so "nearest"
  // alone can leave the confirmation under them. Measure what covers the bottom and scroll clear.
  requestAnimationFrame(() => {
    const box = element.getBoundingClientRect();
    const overlap = bottomCover(box) - (window.innerHeight - box.bottom) + 12;
    if (overlap > 0) scrollParent(element).scrollBy({ top: overlap, behavior });
  });
}

/** Height of the fixed or sticky bars (install card, phone tab bar) covering the bottom of the screen. */
export function bottomCover(target: DOMRect) {
  let top = window.innerHeight;
  for (const bar of Array.from(document.querySelectorAll<HTMLElement>(".mn-install, .mn-mobile-nav"))) {
    const position = getComputedStyle(bar).position;
    if (position !== "fixed" && position !== "sticky") continue;
    const rect = bar.getBoundingClientRect();
    if (!rect.height || rect.top < window.innerHeight / 2 || rect.right < target.left || rect.left > target.right) continue;
    top = Math.min(top, rect.top);
  }
  return Math.max(0, window.innerHeight - top);
}

function scrollParent(element: HTMLElement): Element | Window {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return window;
}

export function flairocHref(id: string, src: "shop" | "feed" | "explore" | "post", market: string) {
  return `/api/out/flairoc/${encodeURIComponent(id)}?src=${src}&market=${encodeURIComponent(market)}`;
}
