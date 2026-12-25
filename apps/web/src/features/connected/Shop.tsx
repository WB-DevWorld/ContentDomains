"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SignupConsent } from "./legal-links";
import { signInPath, signupPath } from "./mode";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { useStillHere, useViewerKey } from "./use-viewer-key";
import { useBillingName } from "./BillingName";
import { Loading, Problem } from "./Shell";
import { useProductImpressions } from "./product-impressions";
import { DEFAULT_FILTERS, filtersFromSearch, productPath, shopQuery, type ShopFilters, type ShopOption, type ShopVariation } from "./shop-helpers";
import "./v10-shop.css";
import { QuickQuestion } from "./QuickQuestion";
import { soldByLine } from "./shop-journey";
import { useShopCurrency, withCurrency } from "./shop-currency";
import ShopFilterBar from "./ShopFilters";
import { EmptyBag, GuestBag, RecentlyViewed, ShopBar, ShopCard, ShopCurrencyChoice, ShopFacts, ShopPhoto, ShopToast, catalogItem, useGuestBag, useGuestBagMove } from "./ShopParts";
import { NO_REFINE, refineFromSearch, refineProducts, withRefine, type Refine } from "./shop-refine";
import { setGuestQuantity } from "./shop-local";
import { useShopSaves } from "./ShopSaves";
import { OrderHelp, PayingMeans, ReturnsPromise } from "./ShopPromise";
import { isSavedMessage } from "./shop-saves";
import type { Fact } from "./shop-facts";
import { canReview, checkedMessage, orderSteps } from "./shop-journey";
import { WHATSAPP_PATH, type OwnWhatsapp } from "./WhatsappNumber";
import { CheckoutSteps, DeliveryChoices, DeliveryChosen, DeliveryFields, PaymentChoices, ReceiptName, type PayWith } from "./ShopCheckout";
import { CHECKOUT_STEPS, checkoutOptionsPath, deliveryBody, detailsFrom, linePrice, missingPart, openStep, payNow, placeLine, sellerFromSearch, soldNoLonger, stepFromSearch, stepPath, withSavedWhatsapp, type CheckoutOptions, type CheckoutStep, type DeliveryDetails } from "./shop-delivery";
import { MOMO_REVIEW, afterPayment } from "./shop-momo";

// The official Matlao shop, ported from the v10 prototype (M-057). Products, prices and
// stock come from WooCommerce through the API; the bag and orders live on the server.
// On staging (M-056) the API serves v10's sample shelf and simulated payment steps,
// labelled as such; production only ever opens real WooCommerce checkout pages.
export type Product = {
  id: string; title: string; description: string; category: string; price: number; currency: string; stock: number; image: string | null; pickup: boolean; sample: boolean;
  /** M-075 detail fields; optional so an older API answer still renders. */
  images?: { src: string; alt: string }[]; details?: string; sku?: string | null; attributes?: Fact[]; categories?: string[]; createdAt?: string | null;
  /** M-161: the price before a sale, and what one of it is when that is not one piece. On a variable product each version has its own. */
  was?: number; unit?: string;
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
  products: Product[]; source: "woocommerce" | "stores" | "sample" | "none"; reason: string | null; payments: { simulated: boolean; mode: string };
  /** M-075: every category on offer, unfiltered, so the chips stay put while filtering. */
  categories?: string[];
};
type Line = { productId: string; title: string; quantity: number; unitPrice: number; available: boolean; stock: number; pickup: boolean; options?: string; pageId?: string | null; seller?: { group: string; label: string };
  /** M-157: the price's currency, and the seller by name while the shop names sellers. */
  currency?: string; soldBy?: string };
type Stage = "awaiting-payment" | "awaiting-quote" | "quote-ready" | "delivery-due" | "quote-expired" | "ready-to-dispatch" | "dispatched" | "pickup" | "collected" | "refund-pending" | "refunded" | "cancelled" | "needs-review";
export type Order = { id: string; stage: Stage; method: "pickup" | "delivery"; country: string; area: string; lines: { productId?: string; title: string; quantity: number; unitPrice: number; amount?: number; options?: string; soldBy?: string }[]; goods: number; currency: string; simulated: boolean; goodsPaymentUrl: string | null; goodsPaidAt?: string | null; momoExpiresAt?: string | null; quote: number | null; quoteExpiresAt?: string | null; deliveryPaymentUrl: string | null; deliveryPaidAt: string | null; refund: number | null; note: string | null; createdAt: string;
  /** M-117: a connected Medusa store prices delivery before payment; goods and delivery are paid together. */
  backend?: "woocommerce" | "medusa"; amountDue?: number;
  /** M-124: Medusa's order number once the order is placed; the number on the shop's own records. */
  orderNumber?: string | null;
  /** M-143: the courier's phone number and address, and what the shop has confirmed since payment. */
  phone?: string | null; whatsapp?: string | null; address?: string | null; readyAt?: string | null; deliveredAt?: string | null; refunded?: number;
  /** M-143: closed unpaid, but a late payment is still being looked for. */
  checkingPayment?: boolean;
  /** M-151: the delivery choice, how it is paid, and when the MoMo proof was sent. */
  deliveryOption?: { code: string; name: string } | null; payment?: "paystack" | "momo" | null; momoSubmittedAt?: string | null };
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
export function stageText(order: Pick<Order, "stage" | "readyAt" | "deliveredAt" | "payment" | "momoSubmittedAt">) {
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
  const steps = orderSteps(order);
  const sum = (amount: number) => money(amount, order.currency);
  const soldBy = soldByLine(order.lines.map(l => l.soldBy));
  const paid = order.goods + (order.deliveryPaidAt && order.quote ? order.quote : 0);
  return <article className="ms-receipt">
    <header><small>{order.simulated ? "Simulated order" : "Order"} · {order.orderNumber ? `No. ${order.orderNumber}` : order.id.slice(0, 8).toUpperCase()}</small><h2>{stageText(order)}</h2><small className="shp-ordered">Ordered {new Date(order.createdAt).toLocaleDateString("en-GH", { dateStyle: "medium" })}</small></header>
    {steps && <ol className="shp-steps" aria-label="Order progress">{steps.map(step => <li key={step.label} data-state={step.state} aria-current={step.state === "now" ? "step" : undefined}>{step.label}{step.state === "done" && <span className="ms-sr"> (done)</span>}</li>)}</ol>}
    <p>{order.lines.map(l => l.quantity + " × " + l.title + (l.options ? ` (${l.options})` : "")).join(", ")}</p>
    {canReview(order) && <p className="ms-fine">{order.lines.filter(l => l.productId).map((l, at) => <span key={l.productId}>{at > 0 && " · "}<Link href={productPath(l.productId!) + "#reviews"}>Review {l.title}</Link></span>)}</p>}
    <small>{soldBy && soldBy + " · "}{order.deliveryOption && order.method === "delivery" ? order.deliveryOption.name + " · " : ""}{placeLine(order)}</small>
    <dl>
      <div><dt>{stage === "awaiting-payment" ? "Goods to pay" : order.goodsPaidAt ? "Goods paid" : "Goods"}</dt><dd>{sum(order.goods)}</dd></div>
      {order.quote !== null && <div><dt>{order.deliveryPaidAt ? "Delivery paid" : order.backend === "medusa" ? (order.method === "pickup" ? "Pickup" : "Delivery") : "Delivery quote"}</dt><dd>{sum(order.quote)}</dd></div>}
      {(stage === "refund-pending" || stage === "refunded") && order.refund !== null && <div><dt>{stage === "refunded" ? "Full refund confirmed" : order.refunded ? "Still to be refunded" : "Full refund initiated"}</dt><dd>{sum(order.refund)}</dd></div>}
      {Boolean(order.refunded) && stage !== "refunded" && <div><dt>Refunded so far</dt><dd>{sum(order.refunded!)}</dd></div>}
    </dl>
    {stage === "awaiting-payment" && order.payment === "momo" && <>
      <p>{order.momoSubmittedAt ? "Your payment was sent for checking. We’ll notify you when the shop has confirmed it." : "Send the money from your phone before the time runs out, then add the transaction ID and a screenshot."}</p>
      <Link className="ms-primary ms-pay" href={"/shop/pay/?order=" + order.id}>{order.momoSubmittedAt ? "See your payment" : `Pay ${sum(order.amountDue ?? order.goods)} with MoMo`}</Link>
    </>}
    {stage === "awaiting-payment" && order.backend === "medusa" && order.payment !== "momo" && <>
      {order.goodsPaymentUrl && <a className="ms-primary ms-pay" href={order.goodsPaymentUrl}>Pay {sum(order.amountDue ?? order.goods)} on Paystack</a>}
      <p className="ms-fine">Goods and delivery are paid together. Your order is placed once Paystack confirms the payment, and this page updates by itself.</p>
      {offerCheck && <p className="ms-fine">Paid but still shown as unpaid? <button type="button" disabled={busy} onClick={() => act(order, "check-payment")}>Check again</button></p>}

    </>}
    {stage === "awaiting-payment" && order.backend !== "medusa" && order.goodsPaymentUrl && <a className="ms-primary ms-pay" href={order.goodsPaymentUrl} target="_blank" rel="noopener">Pay {sum(order.goods)} on checkout</a>}
    {stage === "awaiting-quote" && <>{order.simulated ? <><p>Goods payment recorded. Simulate the shop issuing a quote to continue.</p><button type="button" disabled={busy} onClick={() => act(order, "issue-quote")}>Simulate delivery quote</button></> : <p>Goods paid. The shop will send your delivery quote.</p>}</>}
    {(stage === "quote-ready" || stage === "delivery-due") && order.quoteExpiresAt && <p className="ms-fine">This quote is valid until {new Date(order.quoteExpiresAt).toLocaleString("en-GH", { dateStyle: "medium", timeStyle: "short" })}.</p>}
    {stage === "quote-expired" && <><p>The delivery quote expired before it was paid. Ask for a new quote, switch to pickup, or cancel for a full refund of your goods.</p><button type="button" disabled={busy} className="ms-primary" onClick={() => act(order, "request-quote")}>Ask for a new quote</button></>}
    {stage === "quote-ready" && <><p>The quote covers delivery to {order.area}. Accept to review the separate payment.</p><button type="button" disabled={busy} className="ms-primary" onClick={() => act(order, "accept-quote")}>Accept quote</button></>}
    {stage === "delivery-due" && (order.simulated
      ? <button type="button" disabled={busy} className="ms-primary" onClick={() => act(order, "pay-delivery")}>Simulate delivery payment · {sum(order.quote ?? 0)}</button>
      : order.deliveryPaymentUrl && <a className="ms-primary ms-pay" href={order.deliveryPaymentUrl} target="_blank" rel="noopener">Pay delivery · {sum(order.quote ?? 0)}</a>)}
    {(stage === "quote-ready" || stage === "delivery-due" || stage === "quote-expired") && (confirmDecline
      ? <div role="group" aria-label="Confirm cancelling the order">
          <p>Cancel this order and refund {sum(order.goods)} for the goods? This can’t be undone.</p>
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
    {stage === "cancelled" && order.payment === "momo" && <p>{afterPayment(order)} <Link href="/help/contact/">Contact us</Link></p>}
    {stage === "needs-review" && <p>{order.payment === "momo" ? MOMO_REVIEW : order.note ?? "The shop is checking this payment."}</p>}
    {order.goodsPaidAt && <OrderHelp />}
    <details><summary>Payment record</summary>
      <p>Goods · {sum(order.goods)}</p>
      {order.deliveryPaidAt && order.quote !== null && <p>Delivery · {sum(order.quote)}</p>}
      {stage === "refunded" && order.refund !== null && <p>Refund · {sum(order.refund)}</p>}
      <small>Final net payment · {sum(stage === "refunded" || !order.goodsPaidAt ? 0 : Math.max(0, paid - (order.refunded ?? 0)))}</small>
    </details>
  </article>;
}

export type ShopView = "shelf" | "bag" | "orders";
/** Cards drawn at first and with each "Show more", so a long shelf stays light on slow phones. */
const SHELF_STEP = 24;
/** Under this many products the shelf needs no filters or sorting (EA-035). */
const FEW_PRODUCTS = 8;

/** M-144: the shelf, the bag with checkout, and orders are separate pages over one state. */
export default function Shop({ view = "shelf" }: { view?: ShopView }) {
  return <ShopFor key={useViewerKey()} view={view} />;
}
function ShopFor({ view }: { view: ShopView }) {
  const { session, status: sessionStatus } = useSession();
  const router = useRouter();
  const stillHere = useStillHere();
  const market = useMarket();
  // M-075: search, category, sort, stock and source are filtered by the API; the address keeps them.
  const [filters, setFilters] = useState<ShopFilters>(DEFAULT_FILTERS);
  const impression = useProductImpressions("shop");
  const [typed, setTyped] = useState("");
  const [refine, setRefine] = useState<Refine>(NO_REFINE);
  // The address is read once before the first request, so a filtered link asks only once.
  const [ready, setReady] = useState(false);
  const [limit, setLimit] = useState(SHELF_STEP);
  const [now, setNow] = useState(0);
  // M-157: only the shelf is seen in another currency. The bag is bought, and paid, in cedis.
  const wantedCurrency = useShopCurrency();
  const currency = view === "shelf" ? wantedCurrency : "GHS";
  const catalog = useResource<Catalog>(ready && view !== "orders" ? withCurrency("/api/shop" + shopQuery(filters), currency) : null, "shop");
  // Keep showing the last shelf while a new filter loads, instead of flashing "Opening".
  const shown = useRef<Catalog | null>(null);
  if (catalog.data) shown.current = catalog.data;
  const bagResource = useResource<Bag>(session ? "/api/shop/bag" : null, viewerScope(session));
  const [bag, setBag] = useState<Bag | null>(null);
  useEffect(() => { setBag(bagResource.data ?? null); }, [bagResource.data]);
  const [status, setStatus] = useState("");
  const toastRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (status) revealToast(toastRef.current); }, [status]);
  const [added, setAdded] = useState("");
  // Only the shelf has save buttons, so only the shelf reads the list.
  const saves = useShopSaves(setAdded, view === "shelf");
  const [removed, setRemoved] = useState<{ id: string; title: string; quantity: number } | null>(null);
  const guestLines = useGuestBag();
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<"delivery" | "pickup">("delivery");
  const [destination, setDestination] = useState("GH");
  const [area, setArea] = useState("");
  // M-151: a connected store's delivery choice and details. Until the member changes them they come from the last order.
  const [picked, setPicked] = useState("");
  const [typedDetails, setTypedDetails] = useState<Partial<DeliveryDetails>>({});
  const [payWith, setPayWith] = useState<PayWith>("paystack");
  const [accept, setAccept] = useState(false);
  const [step, setStep] = useState<CheckoutStep>("bag");
  /** The member has tried to go on, so what is missing is pointed out. */
  const [tried, setTried] = useState(false);
  const stepTitle = useRef<HTMLHeadingElement>(null);
  /** The bag and prices have been read once, so later step changes are the member's (or the shop's) doing. */
  const arrived = useRef(false);
  /** Paystack's page is opening. */
  const [leaving, setLeaving] = useState(false);
  const left = useRef(false);
  const billing = useBillingName();
  // M-117/M-124: a bag can hold items from several shops; one checkout covers one shop.
  const [seller, setSeller] = useState("");
  // M-143: start from the member's last order, so a repeat order needs no retyping.
  const last = useMemo(() => detailsFrom(bag?.orders ?? []), [bag]);
  // M-178: the number saved in the account, read once checkout is past the bag.
  const ownWhatsapp = useResource<OwnWhatsapp>(view === "bag" && session && step !== "bag" ? WHATSAPP_PATH : null, viewerScope(session));
  const details = { ...withSavedWhatsapp(last.details, ownWhatsapp.data?.number), ...typedDetails };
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
    if (view === "shelf") {
      const initial = filtersFromSearch(location.search);
      setFilters(initial); setTyped(initial.q); setRefine(refineFromSearch(location.search));
    } else setFilters({ ...DEFAULT_FILTERS, inStock: false }); // A sold-out item in the bag still has a name and a photo.
    setNow(Date.now());
    setReady(true);
  }, [view]);
  // The checkout step is in the address, so the phone's own Back button goes back one step.
  useEffect(() => {
    if (view !== "bag") return;
    const read = () => { setStep(stepFromSearch(location.search)); setSeller(sellerFromSearch(location.search)); setTried(false); };
    read();
    // Back while Paystack is still opening: the order exists by then, so show it.
    const back = () => { if (left.current) location.replace("/shop/orders/"); else read(); };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [view]);
  // Older links pointed at the bag and orders on this page.
  useEffect(() => {
    if (view !== "shelf") return;
    const follow = () => {
      if (location.hash === "#ms-bag") router.replace("/shop/bag/");
      else if (location.hash === "#ms-orders") router.replace("/shop/orders/" + location.search);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [view, router]);
  // Search waits for a pause in typing.
  useEffect(() => {
    const timer = window.setTimeout(() => setFilters(current => current.q === typed ? current : { ...current, q: typed }), 300);
    return () => window.clearTimeout(timer);
  }, [typed]);
  useEffect(() => {
    if (!ready || view !== "shelf" || location.hash === "#ms-orders") return;
    const query = withRefine(shopQuery(filters), refine);
    if (location.search !== query) history.replaceState(history.state, "", location.pathname + query + location.hash);
  }, [filters, refine, ready, view]);
  useEffect(() => { setLimit(SHELF_STEP); }, [filters, refine]);
  // Coming from checkout: say what is next once the new order is on the page.
  const newest = bag?.orders[0];
  useEffect(() => {
    if (view !== "orders" || !newest || !new URLSearchParams(location.search).has("placed")) return;
    history.replaceState(history.state, "", location.pathname);
    setStatus(newest.simulated ? "Simulated payment recorded. No money moved."
      : newest.stage !== "awaiting-payment" ? "Your order is in."
      : newest.backend === "medusa" ? "Your order is priced. Check the total below, then pay it on Paystack."
      : "Your order is ready. Choose Pay on checkout below. It updates here once the payment is confirmed.");
  }, [view, newest]);
  const change = (next: Partial<ShopFilters>) => setFilters(current => ({ ...current, ...next }));
  const category = filters.category;
  const data = catalog.data ?? shown.current;
  const settings = data?.settings;
  const pool = permitted(data, market);
  const priceBands = !settings?.dollarsEnabled || currency === "GHS";
  const narrowed = priceBands ? refine : { ...refine, prices: [] };
  const products = refineProducts(pool, narrowed, filters.inStock);
  // The payment and delivery facts describe the shop, so a search that finds nothing does not change them.
  const offered = useRef<Product[]>([]);
  const external = externalFor(data, market);
  const categories = data?.categories ?? Array.from(new Set(pool.map(p => p.category)));
  const marketOpen = Boolean(settings?.officialEnabled && settings.officialCountries.includes(market) && settings.domains.includes("Hair"));
  if (data && !marketOpen) offered.current = [];
  else if (catalog.data && !catalog.loading && (!offered.current.length || !shopQuery({ ...filters, sort: "featured", inStock: true }))) offered.current = pool;
  const filtered = Boolean(withRefine(shopQuery({ ...filters, sort: "featured" }), refine));
  const clearFilters = () => { setTyped(""); setFilters(DEFAULT_FILTERS); setRefine(NO_REFINE); };
  const hasStore = pool.length > 0 || Boolean(marketOpen && data?.reason);
  const hasExternal = external.length > 0;
  const lines = bag?.lines ?? [];
  const guest = !session && sessionStatus !== "loading";
  const qty = (session ? lines : guestLines).reduce((sum, l) => sum + l.quantity, 0);
  const sellers = Array.from(new Map(lines.map(l => [l.seller?.group ?? "woo", l.seller?.label ?? "Matlao"])).entries());
  const sellerGroup = sellers.some(([group]) => group === seller) ? seller : sellers[0]?.[0] ?? "woo";
  const checkoutLines = sellers.length > 1 ? lines.filter(l => (l.seller?.group ?? "woo") === sellerGroup) : lines;
  const total = sellers.length > 1 ? checkoutLines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0) : bag?.total ?? 0;
  // A connected store (Medusa) prices delivery before payment, so there is no separate quote.
  const pricedNow = sellerGroup !== "woo";
  const areas = settings?.deliveryAreas ?? [];
  const deliverable = Boolean(settings?.deliveryCountries.includes(destination));
  // Filters narrow the shelf, so the bag is checked against its own answer and the market.
  const unavailableLines = checkoutLines.some(l => !l.available) || (lines.length > 0 && !marketOpen);
  const countries = settings?.countries ?? { GH: "Ghana" };
  const simulated = data?.payments.simulated === true;
  // M-151: a connected store's delivery choices, priced for exactly this bag and read again after every change to it.
  const offerRead = useResource<CheckoutOptions>(view === "bag" && session && pricedNow && checkoutLines.length && !unavailableLines ? checkoutOptionsPath(sellerGroup, checkoutLines) : null, viewerScope(session));
  // An item that has left the shop: say which, and read the bag again so that it is marked there. The rest can still be bought.
  const leftShop = soldNoLonger(offerRead, checkoutLines);
  useEffect(() => {
    if (leftShop) setStatus(leftShop);
    if (leftShop || offerRead.error) reloadBag();
  }, [leftShop, offerRead.error, reloadBag]);
  const lastOffer = useRef<{ seller: string; offer: CheckoutOptions } | null>(null);
  if (offerRead.data) lastOffer.current = { seller: sellerGroup, offer: offerRead.data };
  // While new prices load the earlier choices stay in place; continuing waits for the new ones. If
  // they could not be read, the earlier prices go: they were for another bag.
  const offer = offerRead.data ?? (!offerRead.error && lastOffer.current?.seller === sellerGroup ? lastOffer.current.offer : null);
  // The shop's own price for the items wins over the listed ones, so the total here is the one charged.
  const goods = offer?.goods ?? total;
  const choice = offer?.options.find(option => option.code === (picked || last.choice));
  const missing = missingPart(choice, details, areas);
  // One thing at a time: the bag, then delivery, then paying.
  const at: CheckoutStep = !lines.length || !session || unavailableLines ? "bag" : openStep(step, !pricedNow || !missing || !offer);
  const payIn = checkoutLines[0]?.currency ?? "GHS";
  const soldBy = soldByLine(checkoutLines.map(l => l.soldBy));
  const due = goods + (choice && at !== "bag" ? choice.price : 0);
  const byMomo = pricedNow && payWith === "momo" && offer?.momo === true;
  const from = sellers.length > 1 ? sellerGroup : "";
  if (payWith === "momo" && offer && !offer.momo) setPayWith("paystack");

  const paying = at === "pay" || (at === "delivery" && !pricedNow);
  function go(next: CheckoutStep) {
    setTried(false); setStatus(""); setStep(next);
    history.pushState(null, "", stepPath(next, from));
  }
  /** On from the bag; a member whose last order already settles delivery goes straight to paying. */
  const checkOut = () => go(pricedNow && choice && !missing ? "pay" : "delivery");
  const form = useRef<HTMLFormElement>(null);
  function next() {
    if (at === "bag") return checkOut();
    if (paying && !simulated && !billing.valid) {
      setTried(true);
      return form.current?.querySelector<HTMLElement>("[autocomplete=name]")?.focus();
    }
    if (paying) return void checkout();
    if (!missing) return go("pay");
    setTried(true);
    form.current?.querySelector<HTMLElement>(missing.field === "choice" ? "[name=delivery-choice]" : `[name=${missing.field}]`)?.focus();
  }
  // A new step starts at its top, and a screen reader hears its name.
  useEffect(() => {
    if (!arrived.current) return;
    window.scrollTo({ top: 0 });
    stepTitle.current?.focus({ preventScroll: true });
  }, [at]);
  // Sent back (a choice went away, stock dropped, or a link opened too far on)? Then that is the step now, and only the button leads on.
  const known = view === "bag" && !leaving && Boolean(session && bag && data);
  useEffect(() => {
    if (!known) return;
    if (at === "bag" || !pricedNow || offer) arrived.current = true;
    if (at === step) return;
    setStep(at);
    history.replaceState(null, "", stepPath(at, from));
  }, [known, at, step, from, pricedNow, offer]);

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
  const inBagOf = (id: string) => (session ? lines.find(l => l.productId === id) : guestLines.find(l => l.id === id))?.quantity ?? 0;
  /** From a shelf card: into the account's bag, or a visitor's bag on this device (M-144). */
  async function addOne(product: Product) {
    if (busy) return;
    const quantity = inBagOf(product.id) + 1;
    if (!session) { setAdded(setGuestQuantity(product.id, quantity) ? `${product.title} is in your bag.` : "This device couldn’t keep your bag. Sign in to add things."); return; }
    setBusy(true); setAdded("");
    try {
      setBag(await api<Bag>(`/api/shop/bag/${encodeURIComponent(product.id)}`, { method: "PUT", csrfToken: session.csrfToken, body: { quantity } }));
      setAdded(`${product.title} is in your bag.`);
    } catch (error) { setAdded(errorText(error)); }
    finally { setBusy(false); }
  }
  function removeLine(line: Line) {
    setRemoved(null);
    void run(async () => {
      setBag(await api<Bag>(`/api/shop/bag/${encodeURIComponent(line.productId)}`, { method: "PUT", csrfToken: session!.csrfToken, body: { quantity: 0 } }));
      if (line.available) setRemoved({ id: line.productId, title: line.title, quantity: line.quantity });
    });
  }
  useGuestBagMove(bag, message => { setAdded(message); reloadBag(); });
  async function checkout() {
    if (needSignIn()) return;
    await run(async () => {
      if (!simulated) await billing.save();
      const bagSnapshot = JSON.stringify(checkoutLines.map(l => [l.productId, l.quantity, l.unitPrice]));
      const how = pricedNow ? { ...deliveryBody(choice!, details, offer?.goods ? goods + choice!.price : undefined), payment: payWith } : { method, country: destination, area, accept };
      try {
        const order = await api<Order>("/api/shop/checkout", { method: "POST", csrfToken: session!.csrfToken, timeoutMs: 60_000, body: { ...how, market, seller: sellerGroup, bagSnapshot } });
        setAccept(false);
        if (!stillHere()) return;
        const pay = payNow(order, due);
        if (!pay) return router.push(order.payment === "momo" ? "/shop/pay/?order=" + order.id : "/shop/orders/?placed=1");
        // The member has just agreed to this total, so nothing else stands before Paystack. Coming back lands on the order.
        left.current = true; setLeaving(true);
        history.replaceState(null, "", "/shop/orders/");
        window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); }, { once: true });
        location.assign(pay);
      } catch (error) {
        // The items are back in the bag; its prices and choices may have changed.
        reloadBag(); if (pricedNow) offerRead.reload();
        throw error;
      }
    });
  }
  function act(order: Order, action: string) {
    void run(async () => {
      const next = await api<Order>(`/api/shop/orders/${encodeURIComponent(order.id)}/steps`, { method: "POST", csrfToken: session!.csrfToken, body: { action } });
      bagResource.reload();
      return next;
    }, next => action === "accept-quote" && !order.simulated ? "Quote accepted. Choose Pay delivery on your order."
      : action === "check-payment" ? (next.stage === "awaiting-payment" ? "Paystack hasn’t confirmed this payment yet. If you’ve paid, it shows here within a minute." : checkedMessage([next.stage])) : "");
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
          if (results.some(r => r && r.stage !== "awaiting-payment")) { setStatus(checkedMessage(results.flatMap(r => r ? [r.stage] : []))); bagResource.reload(); }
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

  const bagProblem = session && bagResource.error ? <Problem message={bagResource.error} retry={bagResource.reload} /> : null;
  const bagLoading = session && !bagResource.error && !bag;
  // Orders need only the bag, so they open even when the catalogue is slow or down.
  if (view === "orders") return <div className="ms-shop shp-shop">
    <ShopToast message={added} onClose={() => setAdded("")} />
    <ShopBar current="orders" count={qty} />
    <div ref={toastRef} role="status" aria-live="polite" className={status ? "ms-toast" : ""}>{status}</div>
    {!session && <section id="ms-orders">
      <div className="ms-heading"><h1>Your orders</h1></div>
      {guest ? <div className="shp-empty"><h2>Sign in to see your orders</h2><p>Your orders, payments and delivery updates are kept in your account.</p><a className="ms-primary" href={signInPath("/shop/orders/")}>Sign in</a><a className="shp-quiet" href={signupPath("/shop/orders/")}>Create an account</a><SignupConsent /></div> : <Loading text="Opening your orders…" />}
    </section>}
    {session && <section id="ms-orders">
      <div className="ms-heading"><h1>Your orders</h1><small>{session.account.displayName}</small></div>
      {bagProblem ?? (bagLoading ? <Loading text="Opening your orders…" /> : bag?.orders.length ? bag.orders.map(o => <OrderReceipt key={o.id} order={o} act={act} busy={busy} offerCheck={checksDone} />) : <div className="shp-empty"><h2>No orders yet</h2><p>When you buy something, you can pay, follow and collect it from here.</p><Link className="ms-primary" href="/shop/">Browse the shop</Link></div>)}
      {/* M-134: one question once an order has reached its buyer (dispatched or collected). */}
      {(() => { const arrived = bag?.orders.find(o => o.stage === "dispatched" || o.stage === "collected"); return arrived ? <QuickQuestion placement="after_delivery" subject={arrived.id} /> : null; })()}
    </section>}
  </div>;

  if (catalog.error && !data) return <div className="ms-shop"><Problem message={catalog.error} retry={catalog.reload} /></div>;
  if (!data) return <div className="ms-shop"><Loading text="Opening the shop…" /></div>;

  const everything = pool.length + external.length;
  const simple = !filtered && everything < FEW_PRODUCTS;
  const waitingToPay = bag?.orders.filter(o => (o.stage === "awaiting-payment" && !o.momoSubmittedAt) || o.stage === "delivery-due").length ?? 0;
  const countrySelect = <label className="shp-country">Shopping in
    <select value={market} onChange={event => { writeMarket(event.target.value); change({ category: "All" }); setRefine(NO_REFINE); setAccept(false); }}>
      {Object.entries(countries).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  </label>;
  const notes = <>
    {simulated && <p className="ms-preview">Staging preview: products are v10 samples and payments are simulated on the server. No money moves.</p>}
    {data?.reason && <p className="ms-preview">{data.reason}</p>}
  </>;

  // The shell already provides the page's <main>.
  if (view === "shelf") return <div className="ms-shop shp-shop">
    <ShopBar current="shelf" count={qty} onShelf={clearFilters} />
    <header className="shp-hero">
      <div><small>MATLAO SHOP</small><h1>The styling shelf</h1><p>Tools and finishing touches for your next look.</p></div>
      <div className="shp-choose">{countrySelect}{settings?.dollarsEnabled && <ShopCurrencyChoice onChange={() => { setRefine(NO_REFINE); offered.current = []; }} />}</div>
    </header>
    {notes}
    {session && waitingToPay > 0 && <p className="shp-nudge"><span>{waitingToPay === 1 ? "An order is" : waitingToPay + " orders are"} waiting for your payment.</span> <Link href="/shop/orders/">Finish paying</Link></p>}
    {(marketOpen || hasExternal || filtered) && <ShopFilterBar filters={filters} refine={narrowed} typed={typed} categories={categories} pool={pool} count={products.length + external.length} busy={catalog.loading} error={catalog.error}
      simple={simple} priceBands={priceBands} partner={Boolean(settings?.externalEnabled && settings.externalCountries.includes(market))}
      onType={setTyped} onSearch={() => change({ q: typed })} change={change} onRefine={setRefine} onClear={clearFilters} />}
    {products.length > 0 && <section aria-labelledby="shp-shelf-title">
      <div className="ms-heading"><h2 id="shp-shelf-title">{category !== "All" ? category : "Matlao essentials"}</h2><small>Official shop · {countries[market] ?? market}</small></div>
      <div className="ms-products shp-products">
        {products.slice(0, limit).map((p, index) => <ShopCard key={p.id} product={p} inBag={inBagOf(p.id)} busy={busy} onAdd={product => void addOne(product)} impression={impression(p.id)} eager={index < 4} now={now} saves={saves} />)}
      </div>
      </section>}
    {filtered && marketOpen && !products.length && !catalog.loading && filters.source !== "flairoc" && <div className="shp-empty" role="status"><h2>Nothing matches{filters.q ? ` “${filters.q}”` : " these filters"}</h2><p>Try fewer filters or another word{filters.q ? ", or see looks that members shared" : ""}.</p><button type="button" className="ms-primary" onClick={clearFilters}>Show everything</button>{filters.q && <Link href={"/explore/?q=" + encodeURIComponent(filters.q)}>See looks for “{filters.q}”</Link>}</div>}
    {hasExternal && <section className="ms-external">
      <div className="ms-heading"><h2>From FLAIROC</h2><small>External shop · {settings?.externalCategories.join(", ")}</small></div>
      <div className="shp-partners">{external.slice(0, limit).map(p => <a key={p.id} href={flairocHref(p.id, "shop", market)} target="_blank" rel="noopener noreferrer">
        <span><small>FLAIROC International</small><strong>{p.title}</strong></span>
        <span>View on FLAIROC <span aria-hidden="true">↗</span><span className="ms-sr"> (opens in a new tab)</span></span>
      </a>)}</div>
    </section>}
    {Math.max(products.length, external.length) > limit && <div className="shp-more"><p>{Math.min(limit, products.length) + Math.min(limit, external.length)} of {products.length + external.length} products shown</p><button type="button" onClick={() => setLimit(value => value + SHELF_STEP)}>Show more</button></div>}
    {data && !hasStore && !hasExternal && !filtered && <div className="shp-empty"><h2>The shop hasn’t opened in {countries[market] ?? market} yet</h2><p>You can still see your earlier orders, or choose another shopping country above.</p><Link href="/explore/">Explore looks</Link></div>}
    <RecentlyViewed />
    <ShopFacts catalog={data} products={offered.current} />
    <ShopToast message={added} onClose={() => setAdded("")}>{isSavedMessage(added) ? <Link href="/shop/saved/">See saved</Link> : added.includes("in your bag.") && <Link href="/shop/bag/">View bag</Link>}</ShopToast>
  </div>;

  return <div className="ms-shop shp-shop">
    {at === "bag" ? <ShopBar current="bag" count={qty} /> : <CheckoutSteps at={at} go={go} />}
    {notes}
    <section id="ms-bag" className="ms-bag shp-bag" data-empty={!qty}>
      <div className="ms-heading"><h1 ref={stepTitle} tabIndex={-1}>{CHECKOUT_STEPS.find(item => item.step === at)!.title}</h1>{at === "bag" && <small>{qty} {qty === 1 ? "item" : "items"}</small>}</div>
      {session && removed && at === "bag" && <p className="shp-undo" role="status">{removed.title} was removed. <button type="button" className="ms-linkish" disabled={busy} onClick={() => void run(async () => {
        setBag(await api<Bag>(`/api/shop/bag/${encodeURIComponent(removed.id)}`, { method: "PUT", csrfToken: session!.csrfToken, body: { quantity: removed.quantity } }));
        setRemoved(null);
      })}>Undo</button></p>}
      {!session ? sessionStatus === "expired" ? <div className="shp-empty"><h2>Sign in again to see your bag</h2><p>Your session ended. Everything in your bag is kept in your account.</p><a className="ms-primary" href={signInPath("/shop/bag/")}>Sign in</a></div> : guest ? <GuestBag lines={guestLines} products={data?.products ?? []} closed={data && !marketOpen ? countries[market] ?? market : ""} loading={!data} /> : <Loading text="Opening your bag…" /> : bagProblem ?? (bagLoading ? <Loading text="Opening your bag…" /> : !lines.length ? <EmptyBag /> : <>
        <form ref={form} noValidate={pricedNow} className="shp-checkout" onSubmit={event => { event.preventDefault(); next(); }}>
          <div className="shp-checkout-main">
            {at === "bag" ? <>
            <ul>{lines.map(l => <li key={l.productId}>
              <span className="shp-line">
                <ShopPhoto src={catalogItem(data?.products ?? [], l.productId)?.variation?.image ?? catalogItem(data?.products ?? [], l.productId)?.product.image ?? null} category={catalogItem(data?.products ?? [], l.productId)?.product.category ?? "Shop"} size={72} />
                <span><strong>{l.pageId ? <Link href={productPath(l.productId)} className="ms-card-link">{l.title}</Link> : l.title}</strong>{l.options && <small className="ms-line-options">{l.options}</small>}<small>{[linePrice(offer, l).each === null ? "" : `${money(linePrice(offer, l).each!, l.currency)} each`, l.soldBy ? `Sold by ${l.soldBy}` : sellers.length > 1 && l.seller ? l.seller.label : ""].filter(Boolean).join(" · ")}</small>
                  {!l.available && <small className="shp-line-issue">{l.stock > 0 ? `Only ${l.stock} left` : l.unitPrice > 0 ? "Out of stock" : "No longer offered"}</small>}
                  <button type="button" className="ms-linkish" disabled={busy} aria-label={`Remove ${l.title}${l.options ? ", " + l.options : ""}`} onClick={() => removeLine(l)}>Remove</button></span>
              </span>
              <div className="ms-stepper">
                <button type="button" disabled={busy} aria-label={"Remove one " + l.title + (l.options ? ", " + l.options : "")} onClick={() => l.quantity === 1 ? removeLine(l) : void setQuantity(l.productId, l.quantity - 1)}>−</button>
                <span>{l.quantity}</span>
                <button type="button" disabled={busy || l.quantity >= l.stock} aria-label={"Add one " + l.title + (l.options ? ", " + l.options : "")} onClick={() => void setQuantity(l.productId, l.quantity + 1)}>+</button>
              </div>
              <strong>{money(linePrice(offer, l).amount, l.currency)}</strong>
            </li>)}</ul>
            {unavailableLines && <p role="status" className="shp-bag-note">{marketOpen ? "Something in your bag can’t be bought as it is. Lower the number or remove it to continue." : `The shop isn’t open in ${countries[market] ?? market}. Choose another shopping country on the shop page to continue.`}</p>}
            </> : !pricedNow ? <>
              <label>Receive your order
                <select value={method} onChange={event => { setMethod(event.target.value as typeof method); setAccept(false); }}>
                  <option value="delivery">Prepaid delivery · quote follows</option>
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
                  {deliverable && <label>Delivery area
                    <input required value={area} maxLength={120} placeholder="Neighbourhood or town" onChange={event => { setArea(event.target.value); setAccept(false); }} />
                  </label>}
                </div>
                {!deliverable
                  ? <p role="status">Delivery to this destination is unavailable. Choose an eligible destination or pickup.</p>
                  : <p>Today covers the goods. Delivery is quoted separately. Declining cancels the order and starts a full goods refund. Dispatch waits for both payments.</p>}
              </>}
              {!simulated && <ReceiptName billing={billing} disabled={busy} tried={tried} />}
              <label className="ms-consent"><input type="checkbox" checked={accept} onChange={event => setAccept(event.target.checked)} required /> {method === "delivery" ? "I understand the separate delivery quote." : `I’ll collect at ${settings?.pickupDesk ?? "the pickup desk"}.`}</label>
            </> : at === "delivery" ? <>
              <DeliveryChoices currency={payIn} options={offer} value={choice?.code ?? ""} onChange={code => { setPicked(code); setTried(false); }} busy={offerRead.loading} error={offerRead.error} retry={offerRead.reload} />
              {tried && missing?.field === "choice" && <p role="alert" className="shp-field-issue">{missing.text}</p>}
              {choice && <DeliveryFields choice={choice} details={details} change={next => setTypedDetails(typed => ({ ...typed, ...next }))} areas={areas} missing={tried ? missing : null} askToKeep={ownWhatsapp.data?.number === null} />}
            </> : !choice ? offerRead.error ? <Problem message={offerRead.error} retry={offerRead.reload} /> : <Loading text="Reading delivery prices…" /> : <>
              <DeliveryChosen choice={choice} details={details} change={() => go("delivery")} />
              {offer?.momo && <PaymentChoices value={payWith} onChange={setPayWith} />}
              {!simulated && <ReceiptName billing={billing} disabled={busy || leaving} tried={tried} />}
            </>}
          </div>
          <aside className="shp-side" aria-label="Order summary">
            {at === "bag" && sellers.length > 1 && <label>Check out items from
              <select value={sellerGroup} onChange={event => { setSeller(event.target.value); setAccept(false); history.replaceState(null, "", stepPath("bag", event.target.value)); }}>
                {sellers.map(([group, label]) => <option key={group} value={group}>{label}</option>)}
              </select>
              <small className="ms-fine">Each shop is paid separately. The other items stay in your bag.</small>
            </label>}
            {at !== "bag" && <p className="shp-side-items">{sellers.length > 1 && <strong>{sellers.find(([group]) => group === sellerGroup)?.[1]}</strong>}{checkoutLines.map(l => `${l.quantity} × ${l.title}${l.options ? ` (${l.options})` : ""}`).join(", ")}</p>}
            {at !== "bag" && soldBy && <p className="shp-side-items">{soldBy}</p>}
            <dl className="shp-summary">
              <div><dt>Items ({checkoutLines.reduce((sum, l) => sum + l.quantity, 0)})</dt><dd>{money(goods, payIn)}</dd></div>
              {at !== "bag" && choice ? <>
                <div><dt>{choice.method === "pickup" ? "Pickup" : "Delivery"}</dt><dd>{choice.price ? money(choice.price, payIn) : "Free"}</dd></div>
                <div data-total><dt>Total to pay</dt><dd>{money(due, payIn)}</dd></div>
              </> : <div><dt>Delivery or pickup</dt><dd>{at === "bag" ? "Next step" : pricedNow ? "Not chosen yet" : "Quoted after"}</dd></div>}
            </dl>
            {paying && <PayingMeans />}
            <div className="shp-buybar shp-paybar">
              {paying && <p className="shp-paying shp-paybar-terms">By paying, you agree to the <a href="/shop/terms/" target="_blank" rel="noopener">Shop terms<span className="ms-sr"> (opens in a new tab)</span></a> and <a href="/shop/returns/" target="_blank" rel="noopener">returns policy<span className="ms-sr"> (opens in a new tab)</span></a>.</p>}
              <span><small>{at !== "bag" && choice ? "Total to pay" : "Items"}</small><strong>{money(due, payIn)}</strong></span>
              <button type="submit" className="ms-primary" disabled={busy || leaving || unavailableLines || (at !== "bag" && pricedNow && !offer?.options.length) || (paying && (pricedNow ? offerRead.loading || !choice : !accept || (method === "delivery" && (!deliverable || area.trim().length < 2)))) || (paying && !simulated && !billing.ready && !billing.missing)}>
                {at === "bag" ? "Check out" : !paying ? "Continue" : simulated ? "Simulate payment" : byMomo ? "Place order" : "Pay now"}
              </button>
            </div>
            {paying && pricedNow && !simulated && <p className="ms-fine" role="status">{leaving ? <>Opening Paystack… Nothing happening? <Link href="/shop/orders/">See your order</Link></> : byMomo ? "Next, we show you where to send the money." : "Next, you pay on Paystack’s secure page. Nothing is charged before that."}</p>}
            {at === "bag" && <p className="ms-fine shp-paying"><ReturnsPromise /></p>}
            <p className="ms-fine">Need help? <Link href="/help/contact/">Ask Matlao</Link></p>
          </aside>
        </form>
      </>)}
    </section>
    {at === "bag" && <RecentlyViewed />}
    <div ref={toastRef} role="status" aria-live="polite" className={status ? "ms-toast" : ""}>{status}</div>
    <ShopToast message={added} onClose={() => setAdded("")} />
  </div>;
}
