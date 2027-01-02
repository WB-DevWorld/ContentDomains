"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SignupConsent } from "./legal-links";
import { signInPath, signupPath } from "./mode";
import { api, ApiError, errorText } from "./api";
import { findPlaced, unanswered } from "./checkout-answer";
import { useResource } from "./resource";
import { useFirstPart } from "./first-data";
import { SHOP_BAG_PATH, SHOP_PATH } from "./page-paths";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { type Product, type External, type Catalog, type Line, type Order, type Bag, stageText, money, useMarket, writeMarket, permitted, soldOutFor, externalFor, revealToast, flairocHref } from "./shop-catalog";
import { useStillHere, useViewerKey } from "./use-viewer-key";
import { notAddedText } from "./shop-bag";
import { useBillingName } from "./BillingName";
import { Loading, Problem } from "./Shell";
import { useProductImpressions } from "./product-impressions";
import { DEFAULT_FILTERS, categoryName, filtersFromSearch, justPaid, openIn, photosFirst, productPath, shopQuery, type ShopFilters } from "./shop-helpers";
import "./v10-shop.css";
import { PushOffer } from "./PushOffer";
import { QuickQuestion } from "./QuickQuestion";
import { soldByLine } from "./shop-journey";
import { useShopCurrency, withCurrency } from "./shop-currency";
import ShopFilterBar from "./ShopFilters";
import { BagCount, EmptyBag, GuestBag, LinePhoto, RecentlyViewed, ShopBar, ShopCard, ShopCurrencyChoice, ShopFacts, ShopToast, catalogItem, useGuestBag, useGuestBagMove } from "./ShopParts";
import { NO_REFINE, refineFromSearch, refineProducts, withRefine, type Refine } from "./shop-refine";
import { setGuestQuantity } from "./shop-local";
import { useShopSaves } from "./ShopSaves";
import { OrderHelp, PayingMeans, ReturnsPromise } from "./ShopPromise";
import { isSavedMessage } from "./shop-saves";
import { canReview, cancelledMessage, checkedMessage, dueText, orderSteps } from "./shop-journey";
import { WHATSAPP_PATH, type OwnWhatsapp } from "./WhatsappNumber";
import { CheckoutSteps, DeliveryChoices, DeliveryChosen, DeliveryFields, PaymentChoices, ReceiptName, type PayWith } from "./ShopCheckout";
import { PlaceManager, PlacePicker, SavePlace } from "./ShopPlaces";
import { dayWords, requestPath } from "./shop-requests";
import { CHECKOUT_STEPS, checkoutOptionsPath, deliveryBody, detailsFrom, linePrice, missingPart, openStep, payNow, placeLine, sellerFromSearch, soldNoLonger, stepFromSearch, stepPath, whereTo, withSavedWhatsapp, NO_DETAILS, ANOTHER_PLACE, placeDetails, type SavedPlace, type CheckoutOptions, type CheckoutStep } from "./shop-delivery";
import CancelOrder from "./ShopCancel";
import { MOMO_REVIEW, afterPayment } from "./shop-momo";
import { NO_DRAFT, clearDelivery, keepDelivery, readDelivery, type DeliveryDraft } from "./delivery-draft";
import { sessionOwnerKey } from "./session-recovery";

// The official Matlao shop, ported from the v10 prototype (M-057). Products, prices and
// stock come from WooCommerce through the API; the bag and orders live on the server.
// On staging (M-056) the API serves v10's sample shelf and simulated payment steps,
// labelled as such; production only ever opens real WooCommerce checkout pages.
function OrderReceipt({ order, act, busy, offerCheck = false, asked = false }: { order: Order; act(order: Order, action: string): void; busy: boolean; offerCheck?: boolean; /** The one a notification or email led to. */ asked?: boolean }) {
  const stage = order.stage;
  const [confirmDecline, setConfirmDecline] = useState(false);
  const steps = orderSteps(order);
  const sum = (amount: number) => money(amount, order.currency);
  const soldBy = soldByLine(order.lines.map(l => l.soldBy));
  const paid = order.goods + (order.deliveryPaidAt && order.quote ? order.quote : 0);
  return <article className="ms-receipt" id={"order-" + order.id} tabIndex={-1} data-asked={asked || undefined}>
    <header><small>{order.simulated ? "Simulated order" : "Order"} · {order.orderNumber ? `No. ${order.orderNumber}` : order.id.slice(0, 8).toUpperCase()}</small><h2>{stageText(order)}</h2><small className="shp-ordered">Ordered {new Date(order.createdAt).toLocaleDateString("en-GH", { dateStyle: "medium" })}</small></header>
    {steps && <ol className="shp-steps" aria-label="Order progress">{steps.map(step => <li key={step.label} data-state={step.state} aria-current={step.state === "now" ? "step" : undefined}>{step.label}{step.state === "done" && <span className="ms-sr"> (done)</span>}</li>)}</ol>}
    <p>{order.lines.map(l => l.quantity + " × " + l.title + (l.options ? ` (${l.options})` : "")).join(", ")}</p>
    {canReview(order) && <p className="ms-fine">{order.lines.filter(l => l.productId).map((l, at) => <span key={l.productId}>{at > 0 && " · "}<Link href={productPath(l.productId!) + "#reviews"}>Review {l.title}</Link></span>)}</p>}
    <small>{soldBy && soldBy + " · "}{order.deliveryOption && order.method === "delivery" ? order.deliveryOption.name + " · " : ""}{placeLine(order)}</small>
    {order.due && <p>{dueText(order.due)}</p>}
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
      {order.checkingPayment && <p>The shop couldn’t place this order: something in it may have just sold out. Please don’t pay for it now. If you already paid, the shop will send your order or refund you in full. <Link href="/help/contact/">Contact Matlao</Link></p>}
      {!order.checkingPayment && order.goodsPaymentUrl && <p>We haven’t received a payment for this order. Pay now, or return the items to your bag.</p>}
      {!order.checkingPayment && order.goodsPaymentUrl && <a className="ms-primary ms-pay" href={order.goodsPaymentUrl}>Pay {sum(order.amountDue ?? order.goods)} on Paystack</a>}
      {!order.checkingPayment && <p className="ms-fine">Goods and delivery are paid together. Just paid? Please don’t pay again: this page updates by itself once Paystack confirms it.</p>}
      {!order.checkingPayment && offerCheck && <p className="ms-fine">Paid but still shown as unpaid? <button type="button" disabled={busy} onClick={() => act(order, "check-payment")}>Check again</button></p>}
      {order.canCancel && <CancelOrder busy={busy} cancel={() => act(order, "cancel")} />}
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
      ? <p>Collect it at {order.area}. Bring the order number.{order.collectBy && <> The shop keeps it until <strong>{dayWords(order.collectBy)}</strong>.</>}</p>
      : <p className="ms-fine">The shop is preparing it. Please don’t travel yet: we’ll tell you when it’s ready to collect at {order.area}.</p>)}
    {order.closedBecause && <p>{order.closedBecause === "you" ? "You cancelled this order." : "No payment arrived within a day, so this order closed."} Its items went back to your bag. <Link href="/shop/bag/">Open your bag</Link></p>}
    {stage === "cancelled" && order.checkingPayment && <p className="ms-fine">{order.closedBecause ? "" : "This order closed without a confirmed payment. "}If you did pay, please don’t pay again: we’re still checking. If nothing changes, <Link href="/help/contact/">contact Matlao</Link> with this order number.</p>}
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
const never = () => () => {};
/** Under this many products the shelf needs no filters or sorting (EA-035). */
const FEW_PRODUCTS = 8;

/** M-144: the shelf, the bag with checkout, and orders are separate pages over one state. */
export default function Shop({ view = "shelf", visitor = false }: { view?: ShopView; /** M-229: the page was made for somebody without a sign-in, so it need not wait to hear that. */ visitor?: boolean }) {
  return <ShopFor key={useViewerKey()} view={view} visitor={visitor} />;
}
function ShopFor({ view, visitor }: { view: ShopView; visitor: boolean }) {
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
  // M-175: the plain shelf, or the bag’s products, came with the page, so it shows at once.
  const sent = useFirstPart(view === "bag" ? SHOP_BAG_PATH : SHOP_PATH) !== null;
  const [ready, setReady] = useState(sent);
  const [limit, setLimit] = useState(SHELF_STEP);
  const [now, setNow] = useState(0);
  // M-157: only the shelf is seen in another currency. The bag is bought, and paid, in cedis.
  const wantedCurrency = useShopCurrency();
  const currency = view === "shelf" ? wantedCurrency : "GHS";
  const catalog = useResource<Catalog>(ready && view !== "orders" ? withCurrency(view === "shelf" ? SHOP_PATH + shopQuery(filters) : SHOP_BAG_PATH, currency) : null, "shop");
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
  // What they chose and typed is kept in this tab until the order is placed, so a refresh loses nothing (EA-111).
  const [{ picked, details: typedDetails, place: pickedPlace = "" }, setTypedDelivery] = useState<DeliveryDraft>(NO_DRAFT);
  const owner = session ? sessionOwnerKey(session) : "";
  // After the first drawing, which must match the server's, and before the bag is read, so ?step=pay still holds.
  useEffect(() => {
    const kept = view === "bag" && owner ? readDelivery(owner) : null;
    if (kept) setTypedDelivery(kept);
  }, [view, owner]);
  const typeDelivery = (next: Partial<DeliveryDraft>) => setTypedDelivery(current => {
    // A saved address in use replaces what was typed before it; otherwise that would come back if the saved one were removed.
    // The phone number is only forgotten, so that a pickup still starts with the one the member gave before.
    const typed = { ...current.details };
    if (next.place && next.place !== ANOTHER_PLACE) { Object.assign(typed, { area: "", address: "", town: "", station: "" }); delete typed.phone; }
    const kept = { picked: next.picked ?? current.picked, details: { ...typed, ...next.details }, place: next.place ?? current.place };
    keepDelivery(owner, kept);
    return kept;
  });
  /** The saved address being changed in checkout (M-243). */
  const [editingPlace, setEditingPlace] = useState("");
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
  /** The answer to "Pay now" never came, and what happened could not be read either (EA-190). */
  const [doubt, setDoubt] = useState<{ look: () => Promise<void> } | null>(null);
  const lostBefore = useRef(false);
  const billing = useBillingName();
  // M-117/M-124: a bag can hold items from several shops; one checkout covers one shop.
  const [seller, setSeller] = useState("");
  // M-143: start from the member's last order, so a repeat order needs no retyping.
  const last = useMemo(() => detailsFrom(bag?.orders ?? []), [bag]);
  // M-178: the number saved in the account, read once checkout is past the bag.
  const ownWhatsapp = useResource<OwnWhatsapp>(view === "bag" && session && step !== "bag" ? WHATSAPP_PATH : null, viewerScope(session));
  // "Keep this number" counts only while the page asks it: never unseen, after the account got a number elsewhere.
  const askToKeep = ownWhatsapp.data?.number === null;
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
      setFilters(initial); setTyped(early => initial.q || early); setRefine(refineFromSearch(location.search));
    } else setFilters(DEFAULT_FILTERS);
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
  // M-224: a notification or an email leads to one order: it is brought into view once, and marked.
  const shelfTitle = useRef<HTMLHeadingElement>(null);
  const [askedOrder, setAskedOrder] = useState("");
  useEffect(() => {
    if (view !== "orders" || !bag || askedOrder) return;
    const id = new URLSearchParams(location.search).get("order");
    if (!id) return;
    setAskedOrder(id);
    if (!bag.orders.some(order => order.id === id)) return setStatus("That order isn’t among your latest orders. Contact Matlao if you need help with it.");
    const card = document.getElementById("order-" + id);
    card?.scrollIntoView({ block: "start" }); card?.focus({ preventScroll: true });
  }, [view, bag, askedOrder]);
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
  const buyable = refineProducts(pool, narrowed, true);
  // M-224: what is sold out comes after everything that can be bought, unless the member hides it.
  const soldOut = filters.inStock ? [] : refineProducts(soldOutFor(data, market), narrowed, false);
  const featured = (list: Product[]) => filters.sort === "featured" ? photosFirst(list) : list;
  const products = [...featured(buyable), ...featured(soldOut)];
  // The payment and delivery facts describe the shop, so a search that finds nothing does not change them.
  const offered = useRef<Product[]>([]);
  const external = externalFor(data, market);
  const categories = (data?.categories ?? Array.from(new Set([...pool, ...soldOutFor(data, market)].map(p => p.category)))).filter(categoryName);
  const marketOpen = Boolean(settings?.officialEnabled && settings.officialCountries.includes(market) && settings.domains.includes("Hair"));
  if (data && !marketOpen) offered.current = [];
  else if (catalog.data && !catalog.loading && (!offered.current.length || !shopQuery({ ...filters, sort: "featured", inStock: false }))) offered.current = pool;
  const filtered = Boolean(withRefine(shopQuery({ ...filters, sort: "featured" }), refine));
  const clearFilters = () => { setTyped(""); setFilters(DEFAULT_FILTERS); setRefine(NO_REFINE); };
  const hasStore = pool.length > 0 || soldOutFor(data, market).length > 0 || Boolean(marketOpen && data?.reason);
  const hasExternal = external.length > 0;
  const lines = bag?.lines ?? [];
  // What a visitor chose is on their device, so the page made on the server never says that the bag is empty.
  const onDevice = useSyncExternalStore(never, () => true, () => false);
  const guest = !session && (sessionStatus !== "loading" || (visitor && onDevice));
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
  // M-243: once the member keeps addresses, the last order no longer fills in where this one goes: that would be a choice nobody made.
  const places = bag?.places ?? [];
  // An address being typed stays the one, also when a usual address arrives from another device meanwhile.
  const typedHere = choice?.kind === "station" ? typedDetails.town || typedDetails.station : typedDetails.area || typedDetails.address;
  const wanted = pickedPlace || (typedHere ? ANOTHER_PLACE : "");
  const where = whereTo(choice, places, wanted, areas);
  const details = { ...withSavedWhatsapp(where.list.length || where.gone ? { ...NO_DETAILS, whatsapp: last.details.whatsapp } : last.details, ownWhatsapp.data?.number), ...typedDetails, ...(where.place ? placeDetails(where.place) : {}), keepWhatsapp: askToKeep && typedDetails.keepWhatsapp === true };
  // Half a change to an address is never passed over: the order would go to the old one.
  const missing = where.place && editingPlace === where.place.id ? { field: "place-name" as const, text: "Save or cancel your changes to this address first." } : where.missing ?? missingPart(choice, details, areas);
  const keepPlaces = (next: SavedPlace[]) => { setBag(current => current && { ...current, places: next }); reloadBag(); };
  // One thing at a time: the bag, then delivery, then paying.
  const at: CheckoutStep = !lines.length || !session || unavailableLines ? "bag" : openStep(step, !pricedNow || !missing || !offer);
  // The address in use is settled once the member sees it filled in: if another device then removes it or marks another as usual, this order is asked about, not sent elsewhere.
  const inUse = where.place && (at === "pay" ? pickedPlace !== where.place.id : at === "delivery" && !pickedPlace) ? where.place.id : "";
  useEffect(() => { if (inUse) typeDelivery({ place: inUse }); }, [inUse]); // eslint-disable-line react-hooks/exhaustive-deps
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
    form.current?.querySelector<HTMLElement>(missing.field === "choice" ? "[name=delivery-choice]" : `[name=${missing.field}]:not(:disabled)`)?.focus();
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
  /** Adds to what the bag holds now; this page may have read it a while ago (EA-191). */
  const addToBag = (product: Product) => api<Bag>(`/api/shop/bag/${encodeURIComponent(product.id)}`, { method: "POST", csrfToken: session!.csrfToken, body: { add: 1 } });
  const setQuantity = (id: string, quantity: number, message = "") => run(async () => {
    const next = await api<Bag>(`/api/shop/bag/${encodeURIComponent(id)}`, { method: "PUT", csrfToken: session!.csrfToken, body: { quantity } });
    setBag(next);
  }, message);
  const inBagOf = (id: string) => (session ? lines.find(l => l.productId === id) : guestLines.find(l => l.id === id))?.quantity ?? 0;
  /** From a shelf card: into the account's bag, or a visitor's bag on this device (M-144). */
  async function addOne(product: Product) {
    if (busy) return;
    if (!session) { setAdded(setGuestQuantity(product.id, inBagOf(product.id) + 1) ? `${product.title} is in your bag.` : "This device couldn’t keep your bag. Sign in to add things."); return; }
    setBusy(true); setAdded("");
    try {
      setBag(await addToBag(product));
      setAdded(`${product.title} is in your bag.`);
    } catch (error) { setAdded(notAddedText(error)); reloadBag(); }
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
  function placed(order: Order) {
    lostBefore.current = false;
    setAccept(false); setDoubt(null);
    // Placed, so the next order starts from this one, also when the member has left this page meanwhile.
    if (readDelivery(owner)) clearDelivery();
    if (!stillHere()) return;
    const pay = payNow(order, due);
    if (!pay) return router.push(order.payment === "momo" ? "/shop/pay/?order=" + order.id : "/shop/orders/?placed=1");
    // The member has just agreed to this total, so nothing else stands before Paystack. Coming back lands on the order.
    left.current = true; setLeaving(true);
    history.replaceState(null, "", "/shop/orders/");
    window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); }, { once: true });
    location.assign(pay);
  }
  /** Whether the order was placed though its answer was lost: goes on with it, or says what is known. Never asks for a second payment. */
  async function findOut(error: unknown) {
    const known = new Set((bag?.orders ?? []).map(order => order.id));
    const wanted = checkoutLines.map(({ productId, quantity }) => ({ productId, quantity }));
    lostBefore.current = true;
    const look = async (cause?: unknown) => {
      setStatus("The connection was lost. Checking whether your order went through…");
      const found = await findPlaced(() => api<Bag>("/api/shop/bag", { timeoutMs: 10_000 }), known, wanted, cause);
      if (found.order) return placed(found.order);
      if (!stillHere()) return;
      if (!found.inBag) { setDoubt({ look: () => look() }); return; }
      setDoubt(null);
      reloadBag(); if (pricedNow) offerRead.reload();
      throw cause instanceof ApiError && cause.status !== 0 ? cause : new Error("The connection was lost, and we see no new order. Your items are still in your bag and nothing was charged. You can try again.");
    };
    await look(error);
  }
  async function checkout() {
    if (needSignIn()) return;
    await run(async () => {
      if (!simulated) await billing.save();
      const bagSnapshot = JSON.stringify(checkoutLines.map(l => [l.productId, l.quantity, l.unitPrice]));
      const how = pricedNow ? { ...deliveryBody(choice!, details, offer?.goods ? goods + choice!.price : undefined), ...(where.place ? { savedPlace: where.place.id } : {}), payment: payWith } : { method, country: destination, area, accept };
      try {
        placed(await api<Order>("/api/shop/checkout", { method: "POST", csrfToken: session!.csrfToken, timeoutMs: 60_000, body: { ...how, market, seller: sellerGroup, bagSnapshot } }));
      } catch (error) {
        // After a lost answer the order may be there all the same, and the next try is then refused for an empty bag.
        if (unanswered(error) || lostBefore.current) return await findOut(error);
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
      // The button that was pressed goes away with the change.
      if (action === "cancel") document.getElementById("order-" + order.id)?.focus({ preventScroll: true });
      return next;
    }, next => action === "accept-quote" && !order.simulated ? "Quote accepted. Choose Pay delivery on your order."
      : action === "cancel" ? cancelledMessage(next)
      : action === "check-payment" ? (next.checkingPayment ? "The shop couldn’t place this order. Please don’t pay for it now." : next.stage === "awaiting-payment" ? "Paystack hasn’t confirmed this payment yet. If you’ve paid, it shows here within a minute." : checkedMessage([next.stage])) : "");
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
          // M-187: sold out meanwhile, or back in stock: the card changes at once.
          else if (results.some((r, i) => r && Boolean(r.checkingPayment) !== Boolean(waiting[i]!.checkingPayment))) bagResource.reload();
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

  useEffect(() => { if (doubt) stepTitle.current?.focus(); }, [doubt]);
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
      {bag && justPaid(bag.orders, now) && <PushOffer about="order" />}
      {bagProblem ?? (bagLoading ? <Loading text="Opening your orders…" /> : bag?.orders.length ? bag.orders.map(o => <OrderReceipt key={o.id} order={o} act={act} busy={busy} offerCheck={checksDone} asked={o.id === askedOrder} />) : <div className="shp-empty"><h2>No orders yet</h2><p>When you buy something, you can pay, follow and collect it from here.</p><Link className="ms-primary" href="/shop/">Browse the shop</Link></div>)}
      {bag?.places?.length ? <PlaceManager places={bag.places} csrfToken={session.csrfToken} saved={keepPlaces} /> : null}
      {/* M-134: one question once an order has reached its buyer (dispatched or collected). */}
      {(() => { const arrived = bag?.orders.find(o => o.stage === "dispatched" || o.stage === "collected"); return arrived ? <QuickQuestion placement="after_delivery" subject={arrived.id} /> : null; })()}
    </section>}
  </div>;

  if (catalog.error && !data) return <div className="ms-shop"><Problem message={catalog.error} retry={catalog.reload} /></div>;
  if (!data) return <div className="ms-shop"><Loading text="Opening the shop…" /></div>;

  const everything = pool.length + soldOutFor(data, market).length + external.length;
  const simple = !filtered && everything < FEW_PRODUCTS;
  const waitingToPay = bag?.orders.filter(o => (o.stage === "awaiting-payment" && !o.momoSubmittedAt && !o.checkingPayment) || o.stage === "delivery-due").length ?? 0;
  function shopIn(country: string) { writeMarket(country); change({ category: "All" }); setRefine(NO_REFINE); setAccept(false); }
  const countrySelect = <label className="shp-country">Shopping in
    <select value={market} onChange={event => shopIn(event.target.value)}>
      {Object.entries(countries).map(([id, name]) => <option key={id} value={id}>{name}{settings && !openIn(settings, id) ? " · not open yet" : ""}</option>)}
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
      <div><h1 ref={shelfTitle} tabIndex={-1}>The Matlao shop</h1><p>Useful products, delivered in Ghana</p></div>
      <div className="shp-choose">{countrySelect}{settings?.dollarsEnabled && <ShopCurrencyChoice onChange={() => { setRefine(NO_REFINE); offered.current = []; }} />}</div>
    </header>
    {notes}
    {session && waitingToPay > 0 && <p className="shp-nudge"><span>{waitingToPay === 1 ? "An order is" : waitingToPay + " orders are"} waiting for your payment.</span> <Link href="/shop/orders/">Finish paying</Link></p>}
    {(marketOpen || hasExternal || filtered) && <ShopFilterBar filters={filters} refine={narrowed} typed={typed} categories={categories} pool={pool} count={products.length + external.length} busy={catalog.loading} error={catalog.error}
      simple={simple} priceBands={priceBands} partner={Boolean(settings?.externalEnabled && settings.externalCountries.includes(market))}
      onType={setTyped} onSearch={() => change({ q: typed })} change={change} onRefine={setRefine} onClear={clearFilters} />}
    {products.length > 0 && <section aria-labelledby="shp-shelf-title">
      <div className="ms-heading"><h2 id="shp-shelf-title">{category !== "All" ? category : "All products"}</h2><small>Official shop · {countries[market] ?? market}</small></div>
      <div className="ms-products shp-products">
        {products.slice(0, limit).map((p, index) => <ShopCard key={p.id} product={p} inBag={inBagOf(p.id)} busy={busy} onAdd={product => void addOne(product)} impression={impression(p.id)} eager={index < 4} first={index < 2} now={now} saves={saves} />)}
      </div>
      </section>}
    {filtered && marketOpen && !products.length && !catalog.loading && filters.source !== "flairoc" && <div className="shp-empty" role="status"><h2>Nothing matches{filters.q ? ` “${filters.q}”` : " these filters"}</h2><p>Try fewer filters or another word{filters.q ? ", or see looks that members shared" : ""}.</p><button type="button" className="ms-primary" onClick={clearFilters}>Show everything</button>{filters.q && <Link href={requestPath({ title: filters.q })}>Ask the shop to get “{filters.q}”</Link>}{filters.q && <Link href={"/explore/?q=" + encodeURIComponent(filters.q)}>See looks for “{filters.q}”</Link>}</div>}
    {hasExternal && <section className="ms-external">
      <div className="ms-heading"><h2>From FLAIROC</h2><small>External shop · {settings?.externalCategories.join(", ")}</small></div>
      <div className="shp-partners">{external.slice(0, limit).map(p => <a key={p.id} href={flairocHref(p.id, "shop", market)} target="_blank" rel="nofollow noopener noreferrer">
        <span><small>FLAIROC International</small><strong>{p.title}</strong></span>
        <span>View on FLAIROC <span aria-hidden="true">↗</span><span className="ms-sr"> (opens in a new tab)</span></span>
      </a>)}</div>
    </section>}
    {Math.max(products.length, external.length) > limit && <div className="shp-more"><p>{Math.min(limit, products.length) + Math.min(limit, external.length)} of {products.length + external.length} products shown</p><button type="button" onClick={() => setLimit(value => value + SHELF_STEP)}>Show more</button></div>}
    {data && !hasStore && !hasExternal && (!filtered || Boolean(settings && !openIn(settings, market))) && <div className="shp-empty"><h2>The shop hasn’t opened in {countries[market] ?? market} yet</h2><p>You can still see your earlier orders, or choose another shopping country above.</p>{market !== "GH" && settings && openIn(settings, "GH") && <button type="button" className="ms-primary" onClick={() => { shopIn("GH"); shelfTitle.current?.focus(); }}>Shop in Ghana</button>}<Link href="/explore/">Explore looks</Link></div>}
    <RecentlyViewed />
    <ShopFacts catalog={data} products={offered.current} />
    <ShopToast message={added} onClose={() => setAdded("")}>{isSavedMessage(added) ? <Link href="/shop/saved/">See saved</Link> : added.includes("in your bag.") && <Link href="/shop/bag/">View bag</Link>}</ShopToast>
  </div>;

  return <div className="ms-shop shp-shop">
    {at === "bag" ? <ShopBar current="bag" count={qty} /> : <CheckoutSteps at={at} go={go} />}
    {notes}
    <section id="ms-bag" className="ms-bag shp-bag" data-empty={!qty}>
      <div className="ms-heading"><h1 ref={stepTitle} tabIndex={-1}>{doubt ? "Did your order go through?" : CHECKOUT_STEPS.find(item => item.step === at)!.title}</h1>{at === "bag" && !doubt && <small>{qty} {qty === 1 ? "item" : "items"}</small>}</div>
      {session && removed && at === "bag" && <p className="shp-undo" role="status">{removed.title} was removed. <button type="button" className="ms-linkish" disabled={busy} onClick={() => void run(async () => {
        setBag(await api<Bag>(`/api/shop/bag/${encodeURIComponent(removed.id)}`, { method: "PUT", csrfToken: session!.csrfToken, body: { quantity: removed.quantity } }));
        setRemoved(null);
      })}>Undo</button></p>}
      {!session ? sessionStatus === "expired" ? <div className="shp-empty"><h2>Sign in again to see your bag</h2><p>Your session ended. Everything in your bag is kept in your account.</p><a className="ms-primary" href={signInPath("/shop/bag/")}>Sign in</a></div> : guest ? <GuestBag lines={guestLines} products={data?.products ?? []} closed={data && !marketOpen ? countries[market] ?? market : ""} loading={!data} /> : <Loading text="Opening your bag…" /> : doubt ? <div className="shp-empty">
        <p>We lost the connection while you were ordering, so your order may already be placed. Please don’t order or pay again before you’ve looked.</p>
        <Link className="ms-primary" href="/shop/orders/">See your orders</Link>
        <button type="button" className="shp-quiet" disabled={busy} onClick={() => void run(doubt.look)}>{busy ? "Checking…" : "Check again"}</button>
      </div> : bagProblem ?? (bagLoading ? <Loading text="Opening your bag…" /> : !lines.length ? <EmptyBag orders={Boolean(bag?.orders.length)} /> : <>
        <form ref={form} noValidate={pricedNow} className="shp-checkout" onSubmit={event => { event.preventDefault(); next(); }}>
          <div className="shp-checkout-main">
            {at === "bag" ? <>
            <ul>{lines.map(l => <li key={l.productId}>
              <span className="shp-line">
                <LinePhoto item={catalogItem(data?.products ?? [], l.productId)} />
                <span><strong>{l.pageId ? <Link href={productPath(l.productId)} className="ms-card-link">{l.title}</Link> : l.title}</strong>{l.options && <small className="ms-line-options">{l.options}</small>}<small>{[linePrice(offer, l).each === null ? "" : `${money(linePrice(offer, l).each!, l.currency)} each`, l.soldBy ? `Sold by ${l.soldBy}` : sellers.length > 1 && l.seller ? l.seller.label : ""].filter(Boolean).join(" · ")}</small>
                  {!l.available && <small className="shp-line-issue">{l.askFirst ? <Link href={requestPath({ productId: l.productId, quantity: l.quantity })}>Ask the shop about this first</Link> : l.stock > 0 ? `Only ${l.stock} left` : l.unitPrice > 0 ? "Sold out" : "No longer offered"}</small>}
                  <button type="button" className="ms-linkish" disabled={busy} aria-label={`Remove ${l.title}${l.options ? ", " + l.options : ""}`} onClick={() => removeLine(l)}>Remove</button></span>
              </span>
              <div className="ms-stepper">
                <button type="button" disabled={busy || (l.askFirst && l.quantity > 1)} data-repeatable="" aria-label={"Remove one " + l.title + (l.options ? ", " + l.options : "")} onClick={() => l.quantity === 1 ? removeLine(l) : void setQuantity(l.productId, l.quantity - 1)}>−</button>
                <BagCount title={l.title + (l.options ? ", " + l.options : "")} count={l.quantity} />
                <button type="button" disabled={busy || l.askFirst || l.quantity >= l.stock} data-repeatable="" aria-label={"Add one " + l.title + (l.options ? ", " + l.options : "")} onClick={() => void setQuantity(l.productId, l.quantity + 1)}>+</button>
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
              <DeliveryChoices currency={payIn} options={offer} value={choice?.code ?? ""} onChange={code => { typeDelivery({ picked: code }); setTried(false); }} busy={offerRead.loading} error={offerRead.error} retry={offerRead.reload} />
              {tried && missing?.field === "choice" && <p role="alert" className="shp-field-issue">{missing.text}</p>}
              {where.gone && missing && <p role="status" className="shp-field-issue">The saved address for this order was removed. Say where it should go.</p>}
              {choice && where.list.length > 0 && <PlacePicker where={where} editing={editingPlace} setEditing={setEditingPlace} picked={wanted === ANOTHER_PLACE} areas={areas} missing={tried ? missing : null} csrfToken={session!.csrfToken} pick={place => { typeDelivery({ place }); setTried(false); }} saved={keepPlaces} />}
              {choice && (!where.list.length || where.place || wanted === ANOTHER_PLACE) && <DeliveryFields choice={choice} part={where.place ? "rest" : undefined} details={details} change={next => typeDelivery({ details: next })} areas={areas} missing={tried ? missing : null} askToKeep={askToKeep} />}
              {choice && choice.kind !== "pickup" && !where.place && (!where.list.length || wanted === ANOTHER_PLACE) && <SavePlace key={choice.kind === "station" ? "station" : "address"} choice={choice} details={details} first={!where.list.length} ready={!missing} notReady={() => { setTried(true); form.current?.querySelector<HTMLElement>(`[name=${missing?.field}]`)?.focus(); }} csrfToken={session!.csrfToken} saved={(next, id) => { keepPlaces(next); typeDelivery({ place: id }); setTried(false); }} />}
            </> : !choice ? offerRead.error ? <Problem message={offerRead.error} retry={offerRead.reload} /> : <Loading text="Reading delivery prices…" /> : <>
              <DeliveryChosen choice={choice} name={where.place?.name} details={details} byMomo={byMomo} change={() => go("delivery")} />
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
              {at === "delivery" && !pricedNow && method === "pickup" ? <>
                <div><dt>Pickup</dt><dd>Free</dd></div>
                <div data-total><dt>Total to pay</dt><dd>{money(due, payIn)}</dd></div>
              </> : at !== "bag" && choice ? <>
                <div><dt>{choice.method === "pickup" ? "Pickup" : "Delivery"}</dt><dd>{choice.price ? money(choice.price, payIn) : "Free"}</dd></div>
                <div data-total><dt>Total to pay</dt><dd>{money(due, payIn)}</dd></div>
              </> : <div><dt>Delivery or pickup</dt><dd>{at === "bag" ? "Next step" : pricedNow ? "Not chosen yet" : "Quoted after"}</dd></div>}
            </dl>
            {paying && <PayingMeans />}
            <div className="shp-buybar shp-paybar">
              {paying && <p className="shp-paying shp-paybar-terms">By paying, you agree to the <a href="/shop/terms/" target="_blank" rel="noopener">Shop terms<span className="ms-sr"> (opens in a new tab)</span></a> and <a href="/shop/returns/" target="_blank" rel="noopener">returns policy<span className="ms-sr"> (opens in a new tab)</span></a>.</p>}
              <span><small>{at !== "bag" && (choice || (!pricedNow && method === "pickup")) ? "Total to pay" : "Items"}</small><strong>{money(due, payIn)}</strong></span>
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
