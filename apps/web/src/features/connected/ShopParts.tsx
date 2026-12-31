"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Icon from "@/components/Icon";
import { api, ApiError } from "./api";
import { signInPath, signupPath } from "./mode";
import { useSession } from "./session";
import { listsAreAMembers } from "./member-device";
import { Loading } from "./Shell";
import { SignupConsent } from "./legal-links";
import { bottomCover, money, productPrice, sellerName, storeHref, type Bag, type Catalog, type Product } from "./shop-catalog";
import { addable, categoryName, productPath, type ShopVariation } from "./shop-helpers";
import { compareLabel } from "./shop-compare";
import { clearSeen, compareRaw, guestBagRaw, moveGuestBag, movedMessage, parseCompare, parseGuestBag, parseSeen, seenRaw, setGuestQuantity, subscribeShopLocal, type GuestLine } from "./shop-local";
import { choicesLine, deliverySentence, isNew, lowStock, pricedBeforePayment } from "./shop-journey";
import { priceAt } from "./shop-steps";
import { conditionBadge, perUnit, wasPrice } from "./shop-facts";
import { SaveProduct, type ShopSaves } from "./ShopSaves";
import { ReturnsPromise } from "./ShopPromise";
import { SHOP_CURRENCIES, chooseCurrency, parseCurrency, useShopCurrency } from "./shop-currency";
import "./v10-shop.css";
import "./shop-front.css";

const none = () => "";
/** A visitor's bag on this device; empty on the server and until the page is live. */
export function useGuestBag(): GuestLine[] {
  const raw = useSyncExternalStore(subscribeShopLocal, guestBagRaw, none);
  return useMemo(() => parseGuestBag(raw), [raw]);
}

/** The products chosen for Compare on this device; empty on the server and until the page is live. */
export function useCompared(): string[] {
  const raw = useSyncExternalStore(subscribeShopLocal, compareRaw, none);
  return useMemo(() => parseCompare(raw), [raw]);
}

/** After sign-in, moves what a visitor chose into their account's bag, once, and says so. */
export function useGuestBagMove(bag: Bag | null, done: (message: string) => void) {
  const { session } = useSession();
  const waiting = useGuestBag().length > 0;
  const running = useRef(false);
  const finished = useRef(done);
  finished.current = done;
  const ready = Boolean(session && bag);
  useEffect(() => {
    if (!ready || !waiting || running.current || !session || !bag) return;
    running.current = true;
    const { csrfToken } = session;
    void moveGuestBag(bag.lines, async (id, quantity) => { await api<Bag>("/api/shop/bag/" + encodeURIComponent(id), { method: "PUT", csrfToken, body: { quantity } }); },
      error => error instanceof ApiError && (error.status === 400 || error.status === 409))
      .then(result => { const message = movedMessage(result); if (message) finished.current(message); });
    // Runs once per page: lines put back after a failure wait for a reload rather than looping.
  }, [ready, waiting, session, bag]);
}

/** The shop's own bar: the shelf, saved products, orders, the bag, asking the shop and, while products are chosen, Compare, on every shop page and at every size. */
export function ShopBar({ current, count, onShelf }: { current: "shelf" | "product" | "saved" | "compare" | "request" | "bag" | "orders"; /** Left out where the page does not read the bag. */ count?: number; onShelf?: () => void }) {
  const chosen = useCompared().length;
  // Two rows on a phone, where only the first stays in view; one row where there is room.
  return <div className="shp-bars">
    <nav className="shp-bar" aria-label="Matlao shop">
      <Link href="/shop/" aria-current={current === "shelf" ? "page" : undefined} onClick={onShelf}>{current === "product" && <span aria-hidden="true">‹ </span>}Shop</Link>
      <Link href="/shop/saved/" aria-current={current === "saved" ? "page" : undefined}>Saved</Link>
      <Link href="/shop/orders/" aria-current={current === "orders" ? "page" : undefined}>Orders</Link>
      <Link href="/shop/bag/" className="shp-bar-bag" aria-current={current === "bag" ? "page" : undefined} aria-label={count === undefined ? "Bag" : "Bag, " + (count === 1 ? "1 item" : count + " items")}><Icon name="bag" size={20} />Bag{Boolean(count) && <b>{count}</b>}</Link>
    </nav>
    <nav className="shp-bar shp-bar-more" aria-label="Help choosing">
      <Link href="/shop/request/" aria-current={current === "request" ? "page" : undefined}>Ask the shop</Link>
      {(chosen > 0 || current === "compare") && <Link href="/shop/compare/" aria-current={current === "compare" ? "page" : undefined} aria-label={compareLabel(chosen)}>Compare{chosen > 0 && ` (${chosen})`}</Link>}
    </nav>
  </div>;
}

/** M-157: cedis or dollars, on the shelf and product pages while the shop offers both. */
export function ShopCurrencyChoice({ onChange }: { onChange?: () => void }) {
  const currency = useShopCurrency();
  return <label className="shp-country shp-currency">Prices in
    <select value={currency} onChange={event => { chooseCurrency(parseCurrency(event.target.value)); onChange?.(); }}>
      {SHOP_CURRENCIES.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
    </select>
  </label>;
}

/** What a shopper wants to know before choosing: paying, delivery, pickup and help. Only what holds today. */
export function ShopFacts({ catalog, products }: { catalog: Catalog; products: Product[] }) {
  const { settings, payments } = catalog;
  const delivery = deliverySentence(products, settings);
  const paystack = !payments.simulated && products.some(pricedBeforePayment);
  const pickup = settings.pickupEnabled && products.some(p => p.pickup && p.store?.mode !== "redirect");
  return <ul className="shp-facts" aria-label="How the shop works">
    {paystack && <li><Icon name="check" size={18} /><span><strong>Pay by card or Mobile Money</strong> on Paystack’s secure page.</span></li>}
    {delivery && <li><Icon name="pin" size={18} /><span><strong>{delivery.split(". ")[0]}.</strong> {delivery.split(". ").slice(1).join(". ")}</span></li>}
    {pickup && <li><Icon name="bag" size={18} /><span><strong>Pickup at {settings.pickupDesk}</strong> once the shop says your order is ready.</span></li>}
    {products.some(p => p.store?.mode !== "redirect") && <li><Icon name="check" size={18} /><span><ReturnsPromise /></span></li>}
    <li><Icon name="info" size={18} /><span><strong>Not sure what to choose?</strong> <Link href="/help/contact/">Ask Matlao</Link></span></li>
  </ul>;
}

/** The smaller copies of one of a product's photos. */
export const photoSizes = (product: Product | undefined, src: string | null | undefined) => product?.images?.find(image => image.src === src)?.sizes;

/** A photo, or an honest panel naming the category when the shop has no photo yet. */
export function ShopPhoto({ src, alt = "", category, size = 400, eager = false, first = false, sizes, shown }: { src: string | null; alt?: string; category: string; size?: number; eager?: boolean; /** M-229: among the first things seen, so it is fetched before the rest. */ first?: boolean; /** M-181: smaller copies of the photo, and how wide the page shows it, so a phone loads no more than it needs. */ sizes?: { src: string; width: number }[]; shown?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  // A small copy that does not load is no reason to show nothing: the shop's own photo is tried once.
  const [plain, setPlain] = useState<string | null>(null);
  const small = Boolean(sizes?.length) && plain !== src;
  const missing = useCallback(() => small ? setPlain(src) : setFailed(src), [small, src]);
  // The page may arrive with its photos in it (M-175): one that failed before React was ready sent its error unheard.
  const failedEarly = useCallback((photo: HTMLImageElement | null) => { if (photo?.complete && photo.currentSrc && !photo.naturalWidth) missing(); }, [missing]);
  if (src && failed !== src) return <img ref={failedEarly} srcSet={small ? sizes?.map(one => `${one.src} ${one.width}w`).join(", ") : undefined} sizes={small ? shown ?? size + "px" : undefined} src={src} alt={alt} width={size} height={size} loading={eager || first ? "eager" : "lazy"} fetchPriority={first ? "high" : undefined} decoding="async" onError={missing} />;
  return <span className="shp-nophoto" role={alt ? "img" : undefined} aria-label={alt ? alt + ", no photo yet" : undefined}>{categoryName(category) && <span aria-hidden="true">{category}</span>}<small aria-hidden="true">No photo yet</small></span>;
}

/** M-161: the price before a sale, crossed out and said in words for screen readers. */
export function WasPrice({ product, chosen = null }: { product: Product; chosen?: ShopVariation | null }) {
  const was = wasPrice(product, chosen);
  return was === null ? null : <> <span className="shp-was"><span className="ms-sr">Before the sale: </span><s>{money(was, product.currency)}</s></span></>;
}

/** One product on a shelf. The whole card leads to its page; the button adds it without leaving. */
export function ShopCard({ product, inBag, busy, onAdd, impression, eager = false, first = false, now, saves, askBack = true }: { product: Product; inBag: number; busy: boolean; onAdd: (product: Product) => void; impression?: (element: Element | null) => void; eager?: boolean; first?: boolean; now: number; saves?: ShopSaves; /** False where the page has its own "Back in stock" choice. */ askBack?: boolean }) {
  const seller = sellerName(product);
  const redirect = product.store?.mode === "redirect";
  const choices = product.variable ? choicesLine(product.variationAttributes) : "";
  const few = product.variable || redirect ? "" : lowStock(product.stock);
  // M-161: goods that are not new say so, and are never marked as new arrivals.
  const badge = conditionBadge(product);
  const room = addable(product.stock, inBag);
  const soldOut = product.stock <= 0;
  const waiting = soldOut && saves?.notices(product.id).notifyStock;
  return <article id={"item-" + product.id} ref={impression} className="shp-card">
    {/* The picture repeats the title link below, so it is skipped by keyboards and screen readers (M-136). */}
    <Link href={productPath(product.id)} className="shp-card-photo" tabIndex={-1} aria-hidden="true">
      <ShopPhoto src={product.image} sizes={photoSizes(product, product.image)} shown="(max-width: 760px) 50vw, 300px" category={product.category} eager={eager} first={first} />
      {product.stock <= 0 ? <em>Sold out</em> : !badge && isNew(product.createdAt, now) && <em>New</em>}
    </Link>
    <div className="shp-card-text">
      {categoryName(product.category) && <small>{product.category}</small>}
      <h3><Link href={productPath(product.id)}>{product.title}</Link></h3>
      {product.description && <p>{product.description}</p>}
      <span className="shp-price-line"><strong className="shp-price">{productPrice(product)}</strong>{perUnit(product)}<WasPrice product={product} /></span>
      <span className="shp-card-note">{[badge, few, choices, seller && (redirect ? "On " : product.seller ? "Sold by " : "From ") + seller].filter(Boolean).join(" · ")}</span>
    </div>
    {soldOut && saves && askBack && !redirect
      // One button throughout, so the keyboard stays on it when its words change.
      ? <button type="button" className="shp-card-action is-quiet" disabled={!saves.ready} aria-disabled={saves.busy || undefined} aria-label={(waiting ? "Stop telling me about " : "Tell me when it’s back: ") + product.title} onClick={() => waiting ? void saves.setNotices(product.id, { notifyStock: false }) : saves.waitFor(product)}>{waiting ? "We’ll tell you · Stop" : "Tell me when it’s back"}</button>
      : redirect && !soldOut
      ? <a className="shp-card-action" href={storeHref(product.id, "shop")} target="_blank" rel="nofollow noopener noreferrer" aria-label={`Buy on ${seller}: ${product.title} (opens in a new tab)`}>Buy on {seller} <span aria-hidden="true">↗</span></a>
      : product.stock <= 0 || product.canBuy === false || product.askFirst
      ? <Link className="shp-card-action is-quiet" href={productPath(product.id)} aria-label={"See details: " + product.title}>See details</Link>
      : product.variable
      ? <Link className="shp-card-action" href={productPath(product.id)} aria-label={"Choose options for " + product.title}>Choose options</Link>
      : <button type="button" className="shp-card-action" data-repeatable="" disabled={busy || room <= 0} aria-label={(room <= 0 ? "All in your bag" : inBag ? `Add 1 more · ${inBag} in bag` : "Add to bag") + ": " + product.title} onClick={() => onAdd(product)}>{room <= 0 ? "All in your bag" : inBag ? `Add 1 more · ${inBag} in bag` : "Add to bag"}</button>}
    {saves && <SaveProduct product={product} saves={saves} />}
  </article>;
}

/** A confirmation that stays in view above the phone bar and install card, without moving the page. */
export function ShopToast({ message, onClose, children }: { message: string; onClose: () => void; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [bottom, setBottom] = useState(16);
  // Measured at each drawing: the bag's own bar can arrive after the message, and would then lie under it (EA-188).
  useEffect(() => { if (!message || !box.current) return;
    const rect = box.current.getBoundingClientRect(), bar = document.querySelector(".shp-buybar")?.getBoundingClientRect();
    setBottom(Math.max(bottomCover(rect), bar?.height ? window.innerHeight - bar.top : 0) + 12); });
  return <div className="shp-toast-region" role="status" aria-live="polite">
    {message && <div className="shp-toast" ref={box} style={{ bottom }}><p>{message}</p>{children}<button type="button" aria-label="Close message" onClick={onClose}><Icon name="x" size={18} /></button></div>}
  </div>;
}

/** Products opened before on this device. Kept here only, and the visitor can clear them. */
export function RecentlyViewed({ except }: { except?: string }) {
  const raw = useSyncExternalStore(subscribeShopLocal, seenRaw, none);
  const seen = useMemo(() => parseSeen(raw).filter(item => item.id !== except), [raw, except]);
  const { session } = useSession();
  // A member's list waits until the page knows that it is them (EA-187); this device may be shared.
  if (!seen.length || (!session && listsAreAMembers())) return null;
  return <section className="shp-seen" aria-labelledby="shp-seen-title">
    <div className="ms-heading"><h2 id="shp-seen-title">Recently viewed</h2><button type="button" className="ms-linkish" onClick={clearSeen}>Clear</button></div>
    <ul className="shp-rail">{seen.map(item => <li key={item.id}><Link href={productPath(item.id)}><ShopPhoto src={item.image} category="Shop" size={160} /><strong>{item.title}</strong><span>{productPrice(item)}</span></Link></li>)}</ul>
  </section>;
}

/** The item behind a bag id, from the catalogue already on the page. */
export function catalogItem(products: Product[], id: string): { product: Product; variation: ShopVariation | null } | null {
  for (const product of products) {
    if (product.id === id && !product.variable) return { product, variation: null };
    const variation = product.variations?.find(v => v.id === id);
    if (variation) return { product, variation };
  }
  return null;
}

/** The photo of a line in the bag. */
export function LinePhoto({ item }: { item: ReturnType<typeof catalogItem> }) {
  const src = item?.variation?.image ?? item?.product.image ?? null;
  return <ShopPhoto src={src} sizes={photoSizes(item?.product, src)} category={item?.product.category ?? "Shop"} size={72} />;
}

/** The number between − and +, said aloud when it changes (M-213). */
export function BagCount({ title, count }: { title: string; count: number }) {
  return <span aria-live="polite" aria-atomic="true">{count}<span className="ms-sr"> of {title}</span></span>;
}

/** A visitor's bag: real prices and stock from the shop now, and one clear step to buy. */
export function GuestBag({ lines, products, closed, loading }: { lines: GuestLine[]; products: Product[]; closed: string; loading: boolean }) {
  if (!lines.length) return <EmptyBag />;
  if (loading) return <Loading text="Opening your bag…" />;
  const rows = lines.map(line => ({ line, item: catalogItem(products, line.id) }));
  const total = rows.reduce((sum, { line, item }) => sum + (item ? priceAt(item.variation ?? item.product, line.quantity) * line.quantity : 0), 0);
  return <>
    {closed && <p className="shp-bag-note" role="status">The shop isn’t open in {closed}. Choose another shopping country on the <Link href="/shop/">shop page</Link> to buy these.</p>}
    <ul>{rows.map(({ line, item }) => {
      const stock = item && !item.product.askFirst ? (item.variation ?? item.product).stock : 0;
      const title = item?.product.title ?? "No longer offered";
      const options = item?.variation ? Object.entries(item.variation.attributes).map(([name, value]) => `${name}: ${value}`).join(" · ") : "";
      return <li key={line.id}>
        <span className="shp-line"><LinePhoto item={item} />
          <span><strong>{item ? <Link href={productPath(line.id)} className="ms-card-link">{title}</Link> : title}</strong>{options && <small className="ms-line-options">{options}</small>}{item && <small>{money(priceAt(item.variation ?? item.product, line.quantity))} each{item.product.seller ? ` · Sold by ${item.product.seller.name}` : ""}</small>}
            {item && stock < line.quantity && <small className="shp-line-issue">{item.product.askFirst ? <Link href={productPath(line.id)}>Ask the shop about this first</Link> : stock > 0 ? `Only ${stock} left` : "Sold out"}</small>}
            <button type="button" className="ms-linkish" aria-label={`Remove ${title}${options ? ", " + options : ""}`} onClick={() => setGuestQuantity(line.id, 0)}>Remove</button></span></span>
        <div className="ms-stepper">
          <button type="button" aria-label={"Remove one " + title} onClick={() => setGuestQuantity(line.id, line.quantity - 1)}>−</button><BagCount title={title} count={line.quantity} />
          <button type="button" disabled={line.quantity >= addable(stock, 0)} aria-label={"Add one " + title} onClick={() => setGuestQuantity(line.id, line.quantity + 1)}>+</button>
        </div>
        <strong>{item ? money(priceAt(item.variation ?? item.product, line.quantity) * line.quantity) : "–"}</strong>
      </li>;
    })}</ul>
    <div className="shp-guest-checkout">
      <dl className="shp-summary"><div><dt>Goods</dt><dd>{money(total)}</dd></div><div><dt>Delivery or pickup</dt><dd>Chosen at checkout</dd></div></dl>
      <a className="ms-primary shp-wide" href={signInPath("/shop/bag/")}>Sign in to check out</a>
      <a className="shp-quiet shp-wide" href={signupPath("/shop/bag/")}>Create an account</a>
      <p className="ms-fine">Your bag is kept on this device and comes with you when you sign in. Your account keeps your orders and tells you when they move.</p>
      <SignupConsent />
    </div>
  </>;
}
export function EmptyBag({ orders = false }: { /** They have ordered before, perhaps a moment ago. */ orders?: boolean }) {
  return <div className="shp-empty"><Icon name="bag" size={30} /><h2>Your bag is empty</h2><p>Add something from the shelf and it waits for you here.</p><Link className="ms-primary" href="/shop/">Browse the shop</Link>{orders && <Link className="shp-quiet" href="/shop/orders/">See your orders</Link>}</div>;
}
