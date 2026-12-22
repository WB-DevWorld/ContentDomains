"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { BillingNameField, useBillingName } from "./BillingName";
import { Loading, Problem } from "./Shell";
import { useProductImpressions } from "./product-impressions";
import { DEFAULT_FILTERS, SHOP_SORTS, filtersFromSearch, productPath, isGhanaPhone, shopQuery, type ShopFilters, type ShopOption, type ShopVariation } from "./shop-helpers";
import "./v10-shop.css";
import { QuickQuestion } from "./QuickQuestion";

// The official Matlao shop, ported from the v10 prototype (M-057). Products, prices and
// stock come from WooCommerce through the API; the bag and orders live on the server.
// On staging (M-056) the API serves v10's sample shelf and simulated payment steps,
// labelled as such; production only ever opens real WooCommerce checkout pages.
export type Product = {
  id: string; title: string; description: string; category: string; price: number; currency: string; stock: number; image: string | null; pickup: boolean; sample: boolean;
  /** M-075 detail fields; optional so an older API answer still renders. */
  images?: { src: string; alt: string }[]; details?: string; sku?: string | null; attributes?: { name: string; options: string[] }[]; categories?: string[]; createdAt?: string | null;
  /** M-077: a variable product; price is then its lowest buyable price, shown as "From". */
  variable?: boolean; variationAttributes?: ShopOption[]; variations?: ShopVariation[];
  /**
   * M-117: the connected store it comes from and, for a Medusa store, the ERPNext company
   * whose goods these are. In redirect mode it is bought on the store's own site.
   */
  store?: { key: string; label: string; mode: "sell" | "redirect" }; company?: string; companyName?: string;
};
/**
 * Who sells a product, for the card label; empty for Matlao's own shop. M-124: the connected
 * store, never the company that supplied it, because the store's seller company sells every
 * order (ERPNext ADR-0011). companyName stays as a fallback for an older API answer.
 */
export const sellerName = (product: Pick<Product, "store" | "companyName">) => product.store?.label ?? product.companyName ?? "";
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
    deliveryAreas?: string[] };
  products: Product[]; source: "woocommerce" | "stores" | "sample" | "none"; reason: string | null; payments: { simulated: boolean; mode: string };
  /** M-075: every category on offer, unfiltered, so the chips stay put while filtering. */
  categories?: string[];
};
type Line = { productId: string; title: string; quantity: number; unitPrice: number; available: boolean; stock: number; pickup: boolean; options?: string; pageId?: string | null; seller?: { group: string; label: string } };
type Stage = "awaiting-payment" | "awaiting-quote" | "quote-ready" | "delivery-due" | "quote-expired" | "ready-to-dispatch" | "dispatched" | "pickup" | "collected" | "refund-pending" | "refunded" | "cancelled" | "needs-review";
type Order = { id: string; stage: Stage; method: "pickup" | "delivery"; country: string; area: string; lines: { title: string; quantity: number; unitPrice: number; options?: string }[]; goods: number; currency: string; simulated: boolean; goodsPaymentUrl: string | null; goodsPaidAt?: string | null; quote: number | null; quoteExpiresAt?: string | null; deliveryPaymentUrl: string | null; deliveryPaidAt: string | null; refund: number | null; note: string | null; createdAt: string;
  /** M-117: a connected Medusa store prices delivery before payment; goods and delivery are paid together. */
  backend?: "woocommerce" | "medusa"; amountDue?: number;
  /** M-124: Medusa's order number once the order is placed; the number on the shop's own records. */
  orderNumber?: string | null;
  /** M-143: the courier's phone number and address, and what the shop has confirmed since payment. */
  phone?: string | null; address?: string | null; readyAt?: string | null; deliveredAt?: string | null; refunded?: number;
  /** M-143: closed unpaid, but a late payment is still being looked for. */
  checkingPayment?: boolean };
export type Bag = { lines: Line[]; total: number; orders: Order[] };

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
export function stageText(order: Pick<Order, "stage" | "readyAt" | "deliveredAt">) {
  if (order.stage === "pickup" && order.readyAt) return "Ready to collect";
  if (order.stage === "dispatched" && order.deliveredAt) return "Delivered";
  return stages[order.stage];
}
export const money = (total: number) => "GHS " + total.toLocaleString("en-GH");
/** A card's price: "From GHS 650" for a variable product (M-077), the price otherwise. */
export const productPrice = (product: Pick<Product, "price" | "variable">) => (product.variable ? "From " : "") + money(product.price);

// The shopping country is a browsing preference on this device, as in v10.
const MARKET_KEY = "matlao:shopping-country";
const MARKET_EVENT = "matlao:shopping-country";
function subscribe(refresh: () => void) { window.addEventListener(MARKET_EVENT, refresh); window.addEventListener("storage", refresh); return () => { window.removeEventListener(MARKET_EVENT, refresh); window.removeEventListener("storage", refresh); }; }
export function useMarket() { return useSyncExternalStore(subscribe, () => { try { return localStorage.getItem(MARKET_KEY) || "GH"; } catch { return "GH"; } }, () => "GH"); }
function writeMarket(country: string) { try { localStorage.setItem(MARKET_KEY, country); } catch { /* preference only */ } window.dispatchEvent(new Event(MARKET_EVENT)); }

export function useCatalog() { return useResource<Catalog>("/api/shop", "shop"); }
export function permitted(catalog: Catalog | null | undefined, market: string, domain = "Hair") {
  if (!catalog || !catalog.settings.officialEnabled || !catalog.settings.officialCountries.includes(market) || !catalog.settings.domains.includes(domain)) return [];
  return catalog.products;
}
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

function OrderReceipt({ order, act, busy, offerCheck = false }: { order: Order; act(order: Order, action: string): void; busy: boolean; offerCheck?: boolean }) {
  const stage = order.stage;
  const [confirmDecline, setConfirmDecline] = useState(false);
  const paid = order.goods + (order.deliveryPaidAt && order.quote ? order.quote : 0);
  return <article className="ms-receipt">
    <header><small>{order.simulated ? "Simulated order" : "Order"} · {order.orderNumber ? `No. ${order.orderNumber}` : order.id.slice(0, 8).toUpperCase()}</small><h3>{stageText(order)}</h3></header>
    <p>{order.lines.map(l => l.quantity + " × " + l.title + (l.options ? ` (${l.options})` : "")).join(", ")}</p>
    <small>{[order.address, order.area].filter(Boolean).join(", ")}{order.phone ? ` · Courier calls ${order.phone}` : ""}</small>
    <dl>
      <div><dt>{stage === "awaiting-payment" ? "Goods to pay" : order.goodsPaidAt ? "Goods paid" : "Goods"}</dt><dd>{money(order.goods)}</dd></div>
      {order.quote !== null && <div><dt>{order.deliveryPaidAt ? "Delivery paid" : order.backend === "medusa" ? (order.method === "pickup" ? "Pickup" : "Delivery") : "Delivery quote"}</dt><dd>{money(order.quote)}</dd></div>}
      {(stage === "refund-pending" || stage === "refunded") && order.refund !== null && <div><dt>{stage === "refunded" ? "Full refund confirmed" : order.refunded ? "Still to be refunded" : "Full refund initiated"}</dt><dd>{money(order.refund)}</dd></div>}
      {Boolean(order.refunded) && stage !== "refunded" && <div><dt>Refunded so far</dt><dd>{money(order.refunded!)}</dd></div>}
    </dl>
    {stage === "awaiting-payment" && order.backend === "medusa" && <>
      {order.goodsPaymentUrl && <a className="ms-primary ms-pay" href={order.goodsPaymentUrl}>Pay {money(order.amountDue ?? order.goods)} on Paystack</a>}
      <p className="ms-fine">Goods and delivery are paid together. Your order is placed once Paystack confirms the payment, and this page updates by itself.</p>
      {offerCheck && <p className="ms-fine">Paid but still shown as unpaid? <button type="button" disabled={busy} onClick={() => act(order, "check-payment")}>Check again</button></p>}

    </>}
    {stage === "awaiting-payment" && order.backend !== "medusa" && order.goodsPaymentUrl && <a className="ms-primary ms-pay" href={order.goodsPaymentUrl} target="_blank" rel="noopener">Pay {money(order.goods)} on checkout</a>}
    {stage === "awaiting-quote" && <>{order.simulated ? <><p>Goods payment recorded. Simulate the shop issuing a quote to continue.</p><button type="button" disabled={busy} onClick={() => act(order, "issue-quote")}>Simulate delivery quote</button></> : <p>Goods paid. The shop will send your delivery quote.</p>}</>}
    {(stage === "quote-ready" || stage === "delivery-due") && order.quoteExpiresAt && <p className="ms-fine">This quote is valid until {new Date(order.quoteExpiresAt).toLocaleString("en-GH", { dateStyle: "medium", timeStyle: "short" })}.</p>}
    {stage === "quote-expired" && <><p>The delivery quote expired before it was paid. Ask for a new quote, switch to pickup, or cancel for a full refund of your goods.</p><button type="button" disabled={busy} className="ms-primary" onClick={() => act(order, "request-quote")}>Ask for a new quote</button></>}
    {stage === "quote-ready" && <><p>The quote covers delivery to {order.area}. Accept to review the separate payment.</p><button type="button" disabled={busy} className="ms-primary" onClick={() => act(order, "accept-quote")}>Accept quote</button></>}
    {stage === "delivery-due" && (order.simulated
      ? <button type="button" disabled={busy} className="ms-primary" onClick={() => act(order, "pay-delivery")}>Simulate delivery payment · {money(order.quote ?? 0)}</button>
      : order.deliveryPaymentUrl && <a className="ms-primary ms-pay" href={order.deliveryPaymentUrl} target="_blank" rel="noopener">Pay delivery · {money(order.quote ?? 0)}</a>)}
    {(stage === "quote-ready" || stage === "delivery-due" || stage === "quote-expired") && (confirmDecline
      ? <div role="group" aria-label="Confirm cancelling the order">
          <p>Cancel this order and refund {money(order.goods)} for the goods? This can’t be undone.</p>
          <button type="button" disabled={busy} onClick={() => { setConfirmDecline(false); act(order, "decline-quote"); }}>Yes, cancel and refund</button>
          <button type="button" disabled={busy} onClick={() => setConfirmDecline(false)}>Keep my order</button>
        </div>
      : <button type="button" disabled={busy} onClick={() => setConfirmDecline(true)}>Decline, cancel and refund goods</button>)}
    {["awaiting-quote", "quote-ready", "delivery-due", "quote-expired"].includes(stage) && <button type="button" disabled={busy} onClick={() => act(order, "switch-pickup")}>Switch to pickup</button>}
    {stage === "refund-pending" && order.simulated && <button type="button" disabled={busy} onClick={() => act(order, "confirm-refund")}>Simulate refund confirmation</button>}
    {stage === "refund-pending" && !order.simulated && <p>The shop refunds the full amount to how you paid. You’ll get a notification when it’s done.</p>}
    {stage === "pickup" && (order.readyAt
      ? <p>Collect it at {order.area}. Bring the order number.</p>
      : <p className="ms-fine">The shop is preparing it. Please don’t travel yet: we’ll tell you when it’s ready to collect at {order.area}.</p>)}
    {stage === "cancelled" && order.checkingPayment && <p className="ms-fine">This order closed without a confirmed payment. If you did pay, please don’t pay again: we’re still checking. If nothing changes, <Link href="/help/contact/">contact Matlao</Link> with this order number.</p>}
    {stage === "needs-review" && <p>{order.note ?? "The shop is checking this payment."}</p>}
    <details><summary>Payment record</summary>
      <p>Goods · {money(order.goods)}</p>
      {order.deliveryPaidAt && order.quote !== null && <p>Delivery · {money(order.quote)}</p>}
      {stage === "refunded" && order.refund !== null && <p>Refund · {money(order.refund)}</p>}
      <small>Final net payment · {money(stage === "refunded" || !order.goodsPaidAt ? 0 : Math.max(0, paid - (order.refunded ?? 0)))}</small>
    </details>
  </article>;
}

export default function Shop() {
  const { session } = useSession();
  const market = useMarket();
  // M-075: search, category, sort, stock and source are filtered by the API; the address keeps them.
  const [filters, setFilters] = useState<ShopFilters>(DEFAULT_FILTERS);
  const impression = useProductImpressions("shop");
  const [typed, setTyped] = useState("");
  const catalog = useResource<Catalog>("/api/shop" + shopQuery(filters), "shop");
  // Keep showing the last shelf while a new filter loads, instead of flashing "Opening".
  const shown = useRef<Catalog | null>(null);
  if (catalog.data) shown.current = catalog.data;
  const bagResource = useResource<Bag>(session ? "/api/shop/bag" : null, viewerScope(session));
  const [bag, setBag] = useState<Bag | null>(null);
  const [status, setStatus] = useState("");
  const toastRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (status) revealToast(toastRef.current); }, [status]);
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<"delivery" | "pickup">("delivery");
  const [destination, setDestination] = useState("GH");
  const [area, setArea] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [accept, setAccept] = useState(false);
  const billing = useBillingName();
  // M-117/M-124: a bag can hold items from several shops; one checkout covers one shop.
  const [seller, setSeller] = useState("");
  useEffect(() => { setBag(bagResource.data ?? null); }, [bagResource.data]);
  // M-143: start from the member's last delivery, so a repeat order needs no retyping.
  const prefilled = useRef(false);
  useEffect(() => {
    if (prefilled.current || !bagResource.data) return;
    prefilled.current = true;
    const last = bagResource.data.orders.find(o => o.method === "delivery" && o.phone && o.address);
    if (!last) return;
    setPhone(current => current || last.phone!); setAddress(current => current || last.address!); setArea(current => current || last.area);
  }, [bagResource.data]);
  // Real payments are confirmed by the provider, so check open orders every 20 seconds while the
  // page is in view, and at once on coming back to it (often from the payment tab).
  const waitingOrder = bag?.orders.some(o => !o.simulated && ["awaiting-payment", "delivery-due", "needs-review", "refund-pending"].includes(o.stage)) ?? false;
  const reloadBag = bagResource.reload;
  useEffect(() => {
    if (!waitingOrder) return;
    const timer = window.setInterval(() => { if (!document.hidden) reloadBag(); }, 20000);
    const returned = () => { if (!document.hidden) reloadBag(); };
    document.addEventListener("visibilitychange", returned);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", returned); };
  }, [waitingOrder, reloadBag]);
  useEffect(() => {
    const initial = filtersFromSearch(location.search);
    setFilters(initial); setTyped(initial.q);
  }, []);
  // Search waits for a pause in typing.
  useEffect(() => {
    const timer = window.setTimeout(() => setFilters(current => current.q === typed ? current : { ...current, q: typed }), 300);
    return () => window.clearTimeout(timer);
  }, [typed]);
  useEffect(() => {
    const query = shopQuery(filters);
    if (location.search !== query) history.replaceState(history.state, "", location.pathname + query + location.hash);
  }, [filters]);
  const change = (next: Partial<ShopFilters>) => setFilters(current => ({ ...current, ...next }));
  const category = filters.category;
  const setCategory = (value: string) => change({ category: value });
  const data = catalog.data ?? shown.current;
  const settings = data?.settings;
  const products = permitted(data, market);
  const external = externalFor(data, market);
  const categories = data?.categories ?? Array.from(new Set(products.map(p => p.category)));
  const marketOpen = Boolean(settings?.officialEnabled && settings.officialCountries.includes(market) && settings.domains.includes("Hair"));
  const filtered = Boolean(shopQuery({ ...filters, sort: "featured" }));
  const hasStore = products.length > 0 || Boolean(marketOpen && data?.reason);
  const hasExternal = external.length > 0;
  const lines = bag?.lines ?? [];
  const qty = lines.reduce((sum, l) => sum + l.quantity, 0);
  const sellers = Array.from(new Map(lines.map(l => [l.seller?.group ?? "woo", l.seller?.label ?? "Matlao"])).entries());
  const sellerGroup = sellers.some(([group]) => group === seller) ? seller : sellers[0]?.[0] ?? "woo";
  const checkoutLines = sellers.length > 1 ? lines.filter(l => (l.seller?.group ?? "woo") === sellerGroup) : lines;
  const total = sellers.length > 1 ? checkoutLines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0) : bag?.total ?? 0;
  // A connected store (Medusa) prices delivery before payment, so there is no separate quote.
  const pricedNow = sellerGroup !== "woo";
  // M-143: a connected store delivers only to the listed areas; the courier needs a number and an address.
  const areas = settings?.deliveryAreas ?? [];
  const deliverable = Boolean(settings?.deliveryCountries.includes(destination)) && (!pricedNow || areas.length > 0);
  const contactReady = pricedNow ? areas.includes(area) && isGhanaPhone(phone) && address.trim().length >= 5 : area.trim().length >= 2;
  // Filters narrow the shelf, so the bag is checked against its own answer and the market.
  const unavailableLines = checkoutLines.some(l => !l.available) || (lines.length > 0 && !marketOpen);
  const countries = settings?.countries ?? { GH: "Ghana" };
  const simulated = data?.payments.simulated === true;

  async function run<T>(job: () => Promise<T>, message: string | ((result: T) => string) = "") {
    if (busy) return;
    setBusy(true); setStatus("");
    try { const result = await job(); setStatus(typeof message === "function" ? message(result) : message); }
    catch (error) { setStatus(errorText(error)); }
    finally { setBusy(false); }
  }
  function needSignIn() {
    if (session) return false;
    setStatus("Sign in to use your bag and see your orders.");
    return true;
  }
  const setQuantity = (id: string, quantity: number, message = "") => run(async () => {
    const next = await api<Bag>(`/api/shop/bag/${encodeURIComponent(id)}`, { method: "PUT", csrfToken: session!.csrfToken, body: { quantity } });
    setBag(next);
  }, message);
  async function checkout() {
    if (needSignIn()) return;
    await run(async () => {
      if (!simulated) await billing.save();
      await api<Order>("/api/shop/checkout", { method: "POST", csrfToken: session!.csrfToken, body: { method, market, country: destination, area, ...(pricedNow && method === "delivery" ? { phone, address } : {}), accept, seller: sellerGroup, bagSnapshot: JSON.stringify(checkoutLines.map(l => [l.productId, l.quantity, l.unitPrice])) } });
      setAccept(false);
      bagResource.reload();
      requestAnimationFrame(() => document.getElementById("ms-orders")?.scrollIntoView({ behavior: "instant" }));
    }, simulated ? "Simulated payment recorded. No money moved." : pricedNow ? "Your order is priced. Check the total in Your orders, then pay it on Paystack." : "Your order is ready. Choose Pay on checkout in Your orders. It updates here once the payment is confirmed.");
  }
  function act(order: Order, action: string) {
    void run(async () => {
      const next = await api<Order>(`/api/shop/orders/${encodeURIComponent(order.id)}/steps`, { method: "POST", csrfToken: session!.csrfToken, body: { action } });
      bagResource.reload();
      return next;
    }, next => action === "accept-quote" && !order.simulated ? "Quote accepted. Choose Pay delivery on your order."
      : action === "check-payment" ? (next.stage === "awaiting-payment" ? "Paystack hasn’t confirmed this payment yet. If you’ve paid, it shows here within a minute." : "Payment confirmed. Your order is placed.") : "");
  }
  // M-117: an order waiting for Paystack is checked by itself, so members never have to
  // press "I've paid". Paystack may send the member back here (with ?reference=…) or to
  // the shop's own page, so the check runs when the page opens with a waiting order and
  // whenever the member comes back to the tab, at most every 15 seconds, then a few more
  // times while Paystack confirms. Only orders still waiting are checked; nothing is asked
  // when none are waiting. A "Check again" fallback appears only after those automatic
  // checks have run out (owner, 18 Dec: the button should not be the normal path).
  const lastCheck = useRef(0);
  const checking = useRef(false);
  const retries = useRef(0);
  const [checksDone, setChecksDone] = useState(false);
  useEffect(() => {
    if (!session || !bag) return;
    const csrfToken = session.csrfToken;
    const check = () => {
      if (checking.current || document.visibilityState !== "visible" || Date.now() - lastCheck.current < 15_000) return;
      const waiting = bag.orders.filter(o => o.backend === "medusa" && o.stage === "awaiting-payment");
      if (!waiting.length) return;
      checking.current = true;
      lastCheck.current = Date.now();
      void Promise.all(waiting.map(o => api<Order>(`/api/shop/orders/${encodeURIComponent(o.id)}/steps`, { method: "POST", csrfToken, body: { action: "check-payment" } }).catch(() => null)))
        .then(results => {
          if (results.some(r => r && r.stage !== "awaiting-payment")) { setStatus("Payment confirmed. Your order is placed."); bagResource.reload(); }
          // Paystack can take a little while to confirm: look again a few times, then stop.
          else if (retries.current < 6) { retries.current++; retry = window.setTimeout(check, 20_000); }
          // After about two minutes of automatic checks, offer a manual check as a fallback.
          else setChecksDone(true);
        })
        .finally(() => { checking.current = false; });
    };
    let retry = 0;
    check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => { window.clearTimeout(retry); window.removeEventListener("focus", check); document.removeEventListener("visibilitychange", check); };
  }, [session, bag, bagResource]);

  if (catalog.error && !data) return <div className="ms-shop"><Problem message={catalog.error} retry={catalog.reload} /></div>;
  if (!data) return <div className="ms-shop"><Loading text="Opening the shop…" /></div>;
  const bagProblem = session && bagResource.error ? <Problem message={bagResource.error} retry={bagResource.reload} /> : null;
  const bagLoading = session && !bagResource.error && !bag;

  // The shell already provides the page's <main>.
  return <div className="ms-shop">
    <header className="ms-hero">
      <div><small>MATLAO SHOP</small><h1>The styling shelf</h1><p>Tools and finishing touches for your next look.</p></div>
      <label>Shopping country
        <select value={market} onChange={event => { writeMarket(event.target.value); setCategory("All"); setAccept(false); }}>
          {Object.entries(countries).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
    </header>
    {simulated && <p className="ms-preview">Staging preview: products are v10 samples and payments are simulated on the server. No money moves.</p>}
    {data?.reason && <p className="ms-preview">{data.reason}</p>}
    {(marketOpen || hasExternal || filtered) && <nav className="ms-tabs" aria-label="Shop categories">
      {["All", ...categories].map(c => <button type="button" aria-pressed={category === c} key={c} onClick={() => setCategory(c)}>{c}</button>)}
      {qty > 0 && <a href="#ms-bag">Bag ({qty})</a>}
    </nav>}
    {(marketOpen || hasExternal || filtered) && <form className="ms-discover" role="search" aria-label="Search the shop" onSubmit={event => { event.preventDefault(); change({ q: typed }); }}>
      <label className="ms-discover-search">Search the shop
        <input type="search" value={typed} maxLength={80} placeholder="Comb, satin, wig…" onChange={event => setTyped(event.target.value)} />
      </label>
      <label>Sort
        <select value={filters.sort} onChange={event => change({ sort: event.target.value as ShopFilters["sort"] })}>
          {SHOP_SORTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </label>
      <label>Shop
        <select value={filters.source} onChange={event => change({ source: event.target.value as ShopFilters["source"] })}>
          <option value="all">Matlao and FLAIROC</option>
          <option value="matlao">Matlao only</option>
          <option value="flairoc">FLAIROC only</option>
        </select>
      </label>
      <label className="ms-consent"><input type="checkbox" checked={filters.inStock} onChange={event => change({ inStock: event.target.checked })} /> In stock only</label>
      {filters.sort.startsWith("price") && hasExternal && <small className="ms-discover-note">Price order applies to Matlao products. FLAIROC prices are on FLAIROC.</small>}
      {catalog.loading && <small className="ms-discover-note" role="status">Updating…</small>}
      {catalog.error && <small className="ms-discover-note" role="alert">{catalog.error}</small>}
    </form>}
    {products.length > 0 && <section>
      <div className="ms-heading"><h2>Matlao essentials</h2><small>Official shop · {countries[market] ?? market}</small></div>
      <div className="ms-products">
        {products.map(p => {
          const inBag = lines.find(l => l.productId === p.id)?.quantity ?? 0;
          return <article id={"item-" + p.id} key={p.id} ref={impression(p.id)}>
            {/* The picture repeats the title link below, so it is skipped by keyboards and screen readers (M-136). */}
            <Link href={productPath(p.id)} className="ms-card-link" tabIndex={-1} aria-hidden="true">
              {p.image ? <img src={p.image} alt="" width={400} height={400} loading="lazy" /> : <div className="ms-noimage" />}
            </Link>
            <div>
              <small>{p.category}{sellerName(p) && <> · {p.store?.mode === "redirect" ? "On " : "From "}{sellerName(p)}</>}</small>
              <h3><Link href={productPath(p.id)} className="ms-card-link">{p.title}</Link></h3>
              <p>{p.description}</p>
              <div className="ms-buy">
                <strong>{productPrice(p)}</strong>
                {p.store?.mode === "redirect"
                  ? <a className="ms-choose" href={storeHref(p.id, "shop")} target="_blank" rel="noopener noreferrer">Buy on {p.store.label} <span aria-hidden="true">↗</span><span className="ms-sr"> (opens in a new tab)</span></a>
                  : p.stock > 0 && p.variable
                  ? <Link className="ms-choose" href={productPath(p.id)} aria-label={"Choose options for " + p.title}>Options <span aria-hidden="true">›</span></Link>
                  : p.stock > 0
                  ? <button type="button" disabled={busy || inBag >= p.stock} aria-label={"Add " + p.title + " to bag"} onClick={() => { if (!needSignIn()) void setQuantity(p.id, inBag + 1, "Added " + p.title + " to your bag."); }}>Add <span aria-hidden="true">+</span></button>
                  : <span className="ms-soldout">Out of stock</span>}
              </div>
            </div>
          </article>;
        })}
      </div>
    </section>}
    {filtered && marketOpen && !products.length && filters.source !== "flairoc" && <p className="ms-preview" role="status">No Matlao products match. <button type="button" className="ms-linkish" onClick={() => { setTyped(""); setFilters(DEFAULT_FILTERS); }}>Clear filters</button></p>}
    {hasExternal && <section className="ms-external">
      <div className="ms-heading"><h2>From FLAIROC</h2><small>External shop · {settings?.externalCategories.join(", ")}</small></div>
      {external.map(p => <a key={p.id} href={flairocHref(p.id, "shop", market)} target="_blank" rel="noopener noreferrer">
        <span><small>FLAIROC International</small><strong>{p.title}</strong></span>
        <span>View on FLAIROC ↗<span className="ms-sr"> (opens in a new tab)</span></span>
      </a>)}
    </section>}
    {data && !hasStore && !hasExternal && !filtered && <p className="ms-preview">The shop hasn’t opened in {countries[market] ?? market}. You can still review previous orders below.</p>}
    {(marketOpen || lines.length > 0) && <section id="ms-bag" className="ms-bag">
      <div className="ms-heading"><h2>Your bag</h2><small>{qty} {qty === 1 ? "item" : "items"}</small></div>
      {!session ? <p><Link href="/account/">Sign in</Link> to use your bag.</p> : bagProblem ?? (bagLoading ? <Loading text="Opening your bag…" /> : !lines.length ? <p>Your bag is empty.</p> : <>
        <ul>{lines.map(l => <li key={l.productId}>
          <span><strong>{l.pageId ? <Link href={productPath(l.productId)} className="ms-card-link">{l.title}</Link> : l.title}</strong>{l.options && <small className="ms-line-options">{l.options}</small>}<small>{money(l.unitPrice)} each{sellers.length > 1 && l.seller ? ` · ${l.seller.label}` : ""}</small></span>
          <div className="ms-stepper">
            <button type="button" disabled={busy} aria-label={"Remove one " + l.title + (l.options ? ", " + l.options : "")} onClick={() => void setQuantity(l.productId, l.quantity - 1)}>−</button>
            <span>{l.quantity}</span>
            <button type="button" disabled={busy || l.quantity >= l.stock} aria-label={"Add one " + l.title + (l.options ? ", " + l.options : "")} onClick={() => void setQuantity(l.productId, l.quantity + 1)}>+</button>
          </div>
          <strong>{money(l.quantity * l.unitPrice)}</strong>
        </li>)}</ul>
        {unavailableLines && <p role="status">An item is no longer offered in this market. Remove it from the bag to continue.</p>}
        <form onSubmit={event => { event.preventDefault(); void checkout(); }}>
          {sellers.length > 1 && <label>Check out items from
            <select value={sellerGroup} onChange={event => { setSeller(event.target.value); setAccept(false); }}>
              {sellers.map(([group, label]) => <option key={group} value={group}>{label}</option>)}
            </select>
            <small className="ms-fine">Each shop is paid separately. The other items stay in your bag.</small>
          </label>}
          <label>Receive your order
            <select value={method} onChange={event => { setMethod(event.target.value as typeof method); setAccept(false); }}>
              <option value="delivery">{pricedNow ? "Prepaid delivery · priced before you pay" : "Prepaid delivery · quote follows"}</option>
              {settings?.pickupEnabled && <option value="pickup">Pickup · {settings.pickupDesk}</option>}
            </select>
          </label>
          {method === "delivery" && <>
            <div className="ms-fields">
              <label>Delivery country
                <select value={destination} onChange={event => { setDestination(event.target.value); setAccept(false); }}>
                  {Object.entries(countries).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              {deliverable && pricedNow && <label>Delivery area
                <select required value={areas.includes(area) ? area : ""} onChange={event => { setArea(event.target.value); setAccept(false); }}>
                  <option value="" disabled>Choose your area</option>
                  {areas.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>}
              {deliverable && !pricedNow && <label>Delivery area
                <input required value={area} maxLength={120} placeholder="Neighbourhood or town" onChange={event => { setArea(event.target.value); setAccept(false); }} />
              </label>}
            </div>
            {deliverable && pricedNow && <>
              <p className="ms-fine">Your area isn’t listed? We don’t deliver there yet.{settings?.pickupEnabled ? ` You can choose pickup at ${settings.pickupDesk}.` : ""}</p>
              <div className="ms-fields">
                <label>Street and house number, or a landmark
                  <input required value={address} minLength={5} maxLength={200} autoComplete="street-address" placeholder="12 Palm Street, behind the pharmacy" onChange={event => { setAddress(event.target.value); setAccept(false); }} />
                </label>
                <label>Phone number for the courier
                  <input required type="tel" inputMode="tel" autoComplete="tel" value={phone} maxLength={20} placeholder="024 123 4567" aria-invalid={phone.length > 0 && !isGhanaPhone(phone)} aria-describedby="ms-phone-hint" onChange={event => setPhone(event.target.value)} />
                  <small id="ms-phone-hint" className="ms-fine">{phone.length > 0 && !isGhanaPhone(phone) ? "Enter a Ghana number, for example 024 123 4567." : "Only the shop and its courier use it, for this order."}</small>
                </label>
              </div>
            </>}
            {!deliverable
              ? <p role="status">Delivery to this destination is unavailable. Choose an eligible destination or pickup.</p>
              : pricedNow
              ? <p>The delivery price is added to your order before you pay. You pay goods and delivery together, then the order is dispatched.</p>
              : <p>Today covers the goods. Delivery is quoted separately. Declining cancels the order and starts a full goods refund. Dispatch waits for both payments.</p>}
          </>}
          {!simulated && <BillingNameField billing={billing} disabled={busy} />}
          <label className="ms-consent"><input type="checkbox" checked={accept} onChange={event => setAccept(event.target.checked)} required /> {method === "delivery" ? (pricedNow ? "I’ll check the delivery price before I pay." : "I understand the separate delivery quote.") : `I’ll collect at the ${settings?.pickupDesk ?? "pickup desk"}.`}</label>
          <button type="submit" className="ms-primary" disabled={busy || unavailableLines || !accept || (!simulated && !billing.valid) || (method === "delivery" && (!deliverable || !contactReady))}>
            {simulated ? "Simulate goods payment" : pricedNow ? "Continue to payment" : "Pay for goods"} · {money(total)}{pricedNow && method === "delivery" ? " + delivery" : ""}
          </button>
        </form>
      </>)}
    </section>}
    <div ref={toastRef} role="status" aria-live="polite" className={status ? "ms-toast" : ""}>{status}</div>
    {session && <section id="ms-orders">
      <div className="ms-heading"><h2>Your orders</h2><small>{session.account.displayName}</small></div>
      {bagProblem ?? (bagLoading ? <Loading text="Opening your orders…" /> : bag?.orders.length ? bag.orders.map(o => <OrderReceipt key={o.id} order={o} act={act} busy={busy} offerCheck={checksDone} />) : <p>No orders yet.</p>)}
      {/* M-134: one question once an order has reached its buyer (dispatched or collected). */}
      {(() => { const arrived = bag?.orders.find(o => o.stage === "dispatched" || o.stage === "collected"); return arrived ? <QuickQuestion placement="after_delivery" subject={arrived.id} /> : null; })()}
    </section>}
  </div>;
}
