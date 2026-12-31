"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { api } from "./api";
import { notAddedText } from "./shop-bag";
import { useResource } from "./resource";
import { shopProductPath } from "./page-paths";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { useStillHere, useViewerKey } from "./use-viewer-key";
import { Loading, Problem } from "./Shell";
import { money, productPrice, sellerName, storeHref, useMarket, writeMarket, type Bag, type Catalog, type Product, type ShopLink } from "./shop-catalog";
import { addable, categoryName, choiceReason, chosenVariation, initialChoice, optionState, productPath, sendProductView, stockWords, type Choice } from "./shop-helpers";
import ProductReviews from "./ProductReviews";
import { CompareProduct, isCompareMessage } from "./ShopCompare";
import LengthGuide from "./LengthGuide";
import ShopGallery from "./ShopGallery";
import ShopLooks from "./ShopLooks";
import { conditionOf, factGroups, factsFor, perUnit } from "./shop-facts";
import { priceAt, shownSteps, stepWords } from "./shop-steps";
import { requestPath } from "./shop-requests";
import { chooseCurrency, useShopCurrency, withCurrency } from "./shop-currency";
import { RecentlyViewed, ShopBar, ShopCard, ShopCurrencyChoice, ShopToast, WasPrice, photoSizes, useGuestBag, useGuestBagMove } from "./ShopParts";
import { BackInStock, SaveProduct, useShopSaves } from "./ShopSaves";
import { isSavedMessage } from "./shop-saves";
import { ReturnsPromise } from "./ShopPromise";
import { deliverySentence, lengthInches, lookTag, pricedBeforePayment } from "./shop-journey";
import { rememberSeen, setGuestQuantity } from "./shop-local";
import "./v10-shop.css";

// An official product's page (M-075): /shop/product/?id=woo-123. Everything shown comes
// from WooCommerce through GET /api/shop/products/:id; nothing is added here. FLAIROC
// products never have a page: they open on FLAIROC. M-077: a variable product shows one
// radio group per option; price, stock, photo and SKU follow the chosen variation, and
// nothing can be added until a whole combination that is in stock is chosen.
type Detail = {
  product: Product;
  related: Product[];
  /** M-077: the variation named in the address (woo-<parent>-<variation>), chosen on opening. */
  selected?: string | null;
  settings: Catalog["settings"];
  payments: { simulated: boolean; mode: string };
};

export default function ShopProduct() {
  return <ProductFor key={useViewerKey()} />;
}
function ProductFor() {
  const id = useSearchParams().get("id") ?? "";
  const { session } = useSession();
  const router = useRouter();
  const stillHere = useStillHere();
  const market = useMarket();
  const currency = useShopCurrency();
  const detail = useResource<Detail>(id ? withCurrency(shopProductPath(id), currency) : null, "shop");
  const bagResource = useResource<Bag>(session ? "/api/shop/bag" : null, viewerScope(session));
  const [bag, setBag] = useState<Bag | null>(null);
  useEffect(() => { setBag(bagResource.data ?? null); }, [bagResource.data]);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [now, setNow] = useState(0);
  useEffect(() => { setNow(Date.now()); }, []);
  const guestLines = useGuestBag();
  useGuestBagMove(bag, message => { setStatus(message); bagResource.reload(); });
  // M-077: the options chosen on a variable product.
  const [choice, setChoice] = useState<Choice>({});
  useEffect(() => { setQuantity(1); setStatus(""); }, [id]);
  // Changing the currency reads the page again; the old one stays until then, so the choice keeps its place and focus.
  const kept = useRef<{ id: string; data: Detail } | null>(null);
  if (detail.data) kept.current = { id, data: detail.data };
  const shown = detail.data ?? (kept.current?.id === id ? kept.current.data : null);
  const product = shown?.product;
  const attributes = useMemo(() => product?.variable ? product.variationAttributes ?? [] : [], [product]);
  const variations = useMemo(() => product?.variable ? product.variations ?? [] : [], [product]);
  const selected = shown?.selected ?? null;
  useEffect(() => { setChoice(initialChoice(attributes, variations, selected)); }, [attributes, variations, selected]);
  const chosen = product?.variable ? chosenVariation(attributes, variations, choice) : null;
  const loadedId = product?.id;
  useEffect(() => { if (loadedId) sendProductView(loadedId); }, [loadedId]);
  useEffect(() => { if (product) { document.title = product.title + " · Matlao Shop"; if (product.canBuy !== false) rememberSeen({ id: product.id, title: product.title, image: photoSizes(product, product.image)?.[0]?.src ?? product.image, price: product.price, variable: Boolean(product.variable), currency: product.currency }); } }, [product]);
  const saves = useShopSaves(setStatus);
  const buyRow = useRef<HTMLDivElement>(null);
  const count = (session ? bag?.lines ?? [] : guestLines).reduce((sum, line) => sum + line.quantity, 0);

  const back = <ShopBar current="product" count={count} />;
  if (!id) return <div className="ms-shop shp-shop ms-product-page">{back}<div className="ct-empty"><h1>Open a product from the shop.</h1><Link className="ct-button" href="/shop/">Go to the shop</Link></div></div>;
  if (detail.loading && !shown) return <div className="ms-shop shp-shop ms-product-page">{back}<Loading text="Opening the product…" /></div>;
  if (detail.error) {
    const missing = /not offered|closed/i.test(detail.error);
    return <div className="ms-shop shp-shop ms-product-page">{back}{missing
      ? <div className="ct-empty"><h1>This product isn’t available.</h1><p>{detail.error}</p><Link className="ct-button" href="/shop/">See the shop</Link></div>
      : <><Problem message={detail.error} retry={detail.reload} />{currency !== "GHS" && <ShopCurrencyChoice />}</>}
      {/* Someone who bought it can still read and write its reviews. */}
      {missing && session && !id.startsWith("wcs-") && <ProductReviews productId={id} />}</div>;
  }
  if (!shown || !product) return null;
  const { settings, related, payments } = shown;
  // Photos of options that the shop did not repeat in the main set come after it.
  const own = product.images?.length ? product.images : product.image ? [{ src: product.image, alt: product.title }] : [];
  const images = [...own, ...variations.filter(v => v.image).map(v => ({ src: v.image!, alt: `${product.title}, ${Object.values(v.attributes).join(", ")}` }))].filter((image, at, all) => all.findIndex(other => other.src === image.src) === at);
  const sellsHere = settings.officialEnabled && settings.officialCountries.includes(market) && settings.domains.includes("Hair");
  // A variable product is bought one variation at a time; until one is chosen nothing can be added.
  const reason = product.variable ? choiceReason(attributes, variations, choice) : null;
  const itemId = product.variable ? chosen?.id ?? null : product.id;
  const itemStock = product.variable ? chosen?.stock ?? 0 : product.stock;
  const bagged = (key: string) => (session ? bag?.lines.find(l => l.productId === key) : guestLines.find(l => l.id === key))?.quantity ?? 0;
  const inBag = itemId ? bagged(itemId) : 0;
  const room = itemId && !reason ? addable(itemStock, inBag) : 0;
  const sku = chosen?.sku ?? product.sku;
  const specAttributes = (product.attributes ?? []).filter(a => !a.code && !attributes.some(v => v.name === a.name));
  // M-161: what the shop knows about it, as it holds for the chosen version.
  const facts = factsFor(product, chosen);
  const condition = conditionOf(facts);
  const groups = factGroups(facts, condition !== null);
  const amount = Math.max(1, Math.min(quantity, room || 1));
  const countryName = settings.countries[market] ?? market;
  const redirect = product.store?.mode === "redirect";
  const pickup = settings.pickupEnabled && product.pickup;
  const delivery = deliverySentence([product], settings);
  const lengths = attributes.find(a => a.options.filter(option => lengthInches(option) !== null).length > 1);
  const tag = lookTag(product);
  // M-183: prices for several, of the chosen version or of a product without versions.
  const priced = product.variable ? chosen : product;
  const steps = product.canBuy === false || redirect ? [] : priced?.steps ?? [];
  const wholesaleFrom = product.canBuy === false || redirect || !sellsHere ? undefined : priced?.wholesaleFrom;
  const eachNow = priced ? priceAt(priced, inBag + amount) : 0;
  // M-182: what the shop does not have enough of can be asked for.
  const soldOut = product.stock <= 0 || Boolean(chosen && chosen.stock <= 0);

  /** Adds to what the bag holds now, which can be more than this page read when it opened (EA-191). */
  async function put(key: string, more: number, message: string, thenBag = false) {
    if (busy) return;
    setStatus("");
    if (!session) {
      if (!setGuestQuantity(key, bagged(key) + more)) { setStatus("This device couldn’t keep your bag. Sign in to add things."); return; }
      if (thenBag) router.push("/shop/bag/"); else setStatus(message);
      return;
    }
    setBusy(true);
    try {
      setBag(await api<Bag>("/api/shop/bag/" + encodeURIComponent(key), { method: "POST", csrfToken: session.csrfToken, body: { add: more } }));
      if (thenBag) { if (stillHere()) router.push("/shop/bag/"); return; }
      setStatus(message);
    } catch (error) { setStatus(notAddedText(error)); bagResource.reload(); }
    finally { setBusy(false); }
  }
  async function add(thenBag: boolean) {
    if (!product || !itemId) return;
    await put(itemId, amount, `Added ${amount} × ${product.title}${chosen ? " (" + attributes.map(a => chosen.attributes[a.name]).join(", ") + ")" : ""} to your bag.`, thenBag);
    setQuantity(1);
  }
  async function share() {
    if (!product) return;
    const url = new URL(productPath(product.id), location.origin).href;
    try {
      if (typeof navigator.share === "function") { await navigator.share({ title: product.title, url }); return; }
      await navigator.clipboard.writeText(url);
      setStatus("Link copied.");
    } catch (error) {
      if ((error as Error)?.name !== "AbortError") setStatus("Copy the address from your browser to share this product.");
    }
  }

  return <div className="ms-shop shp-shop ms-product-page">
    {back}
    <nav className="shp-crumbs" aria-label="You are here"><Link href="/shop/">Shop</Link>{categoryName(product.category) && <><span aria-hidden="true">›</span><Link href={"/shop/?category=" + encodeURIComponent(product.category)}>{product.category}</Link></>}</nav>
    {payments.simulated && <p className="ms-preview">Staging preview: a v10 sample product with simulated payments. No money moves.</p>}
    <div className="ms-product">
      <ShopGallery key={product.id} images={images} title={product.title} category={product.category} show={chosen?.image ?? null} />
      <section className="ms-product-info" aria-labelledby="ms-product-title">
        <small>{product.seller ? "Sold by " : ""}{sellerName(product) || "Matlao"}{product.sample ? " · Sample" : ""}</small>
        <h1 id="ms-product-title" tabIndex={-1}>{product.title}</h1>
        <p className="ms-product-price" aria-live="polite"><strong>{chosen ? money(chosen.price, product.currency) : productPrice(product)}</strong>{perUnit(product, chosen)}<WasPrice product={product} chosen={chosen} /></p>
        {(steps.length > 0 || wholesaleFrom) && <section className="shp-qty-prices" aria-labelledby="shp-steps-title"><h2 id="shp-steps-title">Price by quantity</h2>
          <dl>{shownSteps(steps, wholesaleFrom).map(step => <div key={step.from} data-now={inBag + amount >= step.from && (step.to === null || inBag + amount <= step.to) || undefined}><dt>{stepWords(step)}</dt><dd>{money(step.price, product.currency)} each</dd></div>)}
            {wholesaleFrom && <div><dt>{wholesaleFrom.toLocaleString("en-GB")} or more</dt><dd><Link href={requestPath({ productId: itemId ?? product.id, quantity: wholesaleFrom, business: true })}>Ask for a wholesale price</Link></dd></div>}</dl>
        </section>}
        <div className="shp-condition-live" aria-live="polite">{condition && <div className="shp-condition"><strong>{condition.label}{condition.grade && <> · {condition.grade}</>}</strong>{condition.faults && <p>Faults and repairs: {condition.faults}</p>}</div>}</div>
        {settings.dollarsEnabled && <><ShopCurrencyChoice />{!detail.loading && currency !== product.currency && !redirect && <p className="ms-fine" role="status">No dollar price for this yet, so it’s shown in cedis.</p>}</>}
        {product.description && <p>{product.description}</p>}
        {product.variable && attributes.length > 0 && <div className="ms-options">
          {attributes.map(attribute => <fieldset key={attribute.name} className="ms-option-group">
            <legend>{attribute.name}{choice[attribute.name] && <span>: {choice[attribute.name]}</span>}</legend>
            <div className="ms-option-list">
              {attribute.options.map(option => {
                const state = optionState(variations, choice, attribute.name, option);
                return <label key={option} className="ms-option" data-state={state}>
                  <input type="radio" name={"ms-option-" + attribute.name} value={option} checked={choice[attribute.name] === option} disabled={busy || state === "none"}
                    onChange={() => { setChoice(current => ({ ...current, [attribute.name]: option })); setQuantity(1); setStatus(""); }} />
                  <span>{option}{state === "out" && <small> · sold out</small>}{state === "none" && <span className="ms-sr"> (not sold with your other choices)</span>}</span>
                </label>;
              })}
            </div>
          </fieldset>)}
          {Object.keys(choice).length > 0 && attributes.some(a => a.options.length > 1) && <button type="button" className="ms-linkish" onClick={() => { setChoice(initialChoice(attributes, variations, null)); setStatus(""); }}>Clear choices</button>}
          {lengths && <LengthGuide options={lengths.options} chosen={choice[lengths.name]} />}
        </div>}
        {redirect
          ? <div className="ms-buy-row" ref={buyRow}><a className="ms-primary" href={storeHref(product.id, "shop")} target="_blank" rel="nofollow noopener noreferrer">Buy on {product.store?.label} <span aria-hidden="true">↗</span><span className="ms-sr"> (opens in a new tab)</span></a></div>
          : product.canBuy === false
          ? <p className="ms-stock" role="status">This can’t be bought in US dollars yet. <button type="button" className="ms-linkish" onClick={() => { chooseCurrency("GHS"); document.querySelector<HTMLSelectElement>(".shp-currency select")?.focus(); /* This button goes away. */ }}>See it in cedis</button></p>
          : product.stock <= 0
          ? <><p className="ms-stock ms-stock-out" role="status">Sold out. It can’t be added to the bag right now.</p>
            <BackInStock product={product} saves={saves} /></>
          : !sellsHere
            ? <p className="ms-stock" role="status">The official shop doesn’t sell in {countryName}. {settings.officialCountries.includes("GH") ? <button type="button" className="ms-linkish" onClick={() => { writeMarket("GH"); document.querySelector<HTMLElement>(".ms-product h1")?.focus(); /* This button goes away. */ }}>Shop in Ghana</button> : <>Change your shopping country on the <Link href="/shop/">shop page</Link>.</>}</p>
            : product.askFirst
            ? <><p className="ms-stock">Ask the shop before you buy this. It says how you can get it.</p>
              <div className="ms-buy-row" ref={buyRow}><Link className="ms-primary" href={requestPath({ productId: itemId ?? product.id })}>Ask the shop</Link></div></>
            : <>
              {reason
                ? <p className={"ms-stock ms-stock-choose" + (/sold out/.test(reason) ? " ms-stock-out" : "")} role="status">{reason}</p>
                : <p className="ms-stock" role="status">{stockWords(itemStock, inBag, amount)}</p>}
              <div className="ms-buy-row" ref={buyRow}>
                <div className="ms-stepper" role="group" aria-label="Quantity">
                  <button type="button" data-each-press="" disabled={busy || amount <= 1} aria-label="One fewer" onClick={() => setQuantity(amount - 1)}>−</button>
                  <span aria-live="polite">{amount}</span>
                  <button type="button" data-each-press="" disabled={busy || amount >= room} aria-label="One more" onClick={() => setQuantity(amount + 1)}>+</button>
                </div>
                <button type="button" disabled={busy || room <= 0} onClick={() => void add(false)}>{!reason && itemId && room <= 0 ? "All in your bag" : "Add to bag"}</button>
                <button type="button" className="ms-primary" disabled={busy || room <= 0} onClick={() => void add(true)}>Buy now</button>
              </div>
              {steps.length > 0 && !reason && room > 0 && <p className="ms-fine" aria-live="polite">{money(eachNow, product.currency)} each for {inBag + amount}{inBag ? ", counting those in your bag" : ""}: {money(Math.round(eachNow * (inBag + amount) * 100) / 100, product.currency)} together.</p>}
            </>}
        {!redirect && sellsHere && product.canBuy !== false && (!product.askFirst || product.stock <= 0) && <p className="shp-ask">{soldOut ? "Need it soon, or a certain number?" : "Need more than the shop has, or buying for a business?"} <Link href={requestPath({ productId: itemId ?? product.id })}>Ask the shop</Link></p>}
        <section className="ms-receive" aria-label="Paying, pickup and delivery">
          <h2>Getting your order</h2>
          {redirect ? <p>{product.store?.label} sells, delivers and supports this product on its own site.</p> : product.askFirst ? <p>The shop tells you how you can get this, and what that costs, when you ask.</p> : <>
            {delivery && <p><strong>{delivery.split(". ")[0]}.</strong> {pricedBeforePayment(product) ? delivery.split(". ").slice(1).join(". ") : "You pay for the goods first; the shop then quotes delivery, which you pay separately. Nothing is dispatched until both are paid, and declining the quote cancels the order with a full goods refund."}</p>}
            {pickup ? <p><strong>{product.pickupOnly ? "Pickup only" : "Pickup"}</strong> at {settings.pickupDesk}, once the shop says your order is ready.</p> : <p><strong>Pickup</strong> is not offered for this item.</p>}
            {!payments.simulated && pricedBeforePayment(product) && <p><strong>Pay by card or Mobile Money</strong> on Paystack’s secure page.</p>}
          </>}
          {!redirect && <p><ReturnsPromise /></p>}
          <p>Question about this item, or something wrong with an order? <Link href="/help/contact/">Contact Matlao</Link></p>
        </section>
        <div className="shp-keep"><SaveProduct product={product} saves={saves} word /><CompareProduct product={product} say={setStatus} /><button type="button" className="ms-share" onClick={() => void share()}>Share</button></div>
        {product.details && product.details !== product.description && <section className="ms-details"><h2>Details</h2>{product.details.split("\n").filter((line, index) => line.trim() && !(index === 0 && line.trim() === product.description.trim())).map((line, index) => <p key={index}>{line}</p>)}</section>}
        {groups.length > 0 && <section className="shp-facts-list" aria-labelledby="shp-facts-title"><h2 id="shp-facts-title">Specifications</h2>
          {groups.map(group => <div key={group.name}>{group.name && <h3>{group.name}</h3>}<dl className="ms-specs">{group.facts.map(fact => <div key={fact.code}><dt>{fact.name}</dt><dd>{fact.options.join(", ")}</dd></div>)}</dl></div>)}
        </section>}
        {product.documents?.length ? <ProductLinks title="Manuals and documents" links={product.documents} /> : null}
        {product.videos?.length ? <ProductLinks title="Videos" links={product.videos} /> : null}
        {(specAttributes.length > 0 || sku || Boolean(product.categories?.length)) && <dl className="ms-specs">
          {specAttributes.map(a => <div key={a.name}><dt>{a.name}</dt><dd>{a.options.join(", ")}</dd></div>)}
          {Boolean(product.categories?.length) && <div><dt>Category</dt><dd>{product.categories!.map((c, i) => <span key={c}>{i > 0 && ", "}<Link href={"/shop/?category=" + encodeURIComponent(c)}>{c}</Link></span>)}</dd></div>}
          {sku && <div><dt>SKU</dt><dd>{sku}</dd></div>}
        </dl>}
      </section>
    </div>
    {!redirect && <ProductReviews key={"reviews-" + product.id} productId={product.id} />}
    {tag && <ShopLooks key={tag} tag={tag} />}
    {related.length > 0 && <section className="ms-related" aria-labelledby="ms-related-title">
      <div className="ms-heading"><h2 id="ms-related-title">{categoryName(product.category) ? "More in " + product.category : "More from the shop"}</h2></div>
      <div className="ms-products shp-products">{related.map(p => <ShopCard key={p.id} product={p} inBag={bagged(p.id)} busy={busy} now={now} saves={saves} onAdd={item => void put(item.id, 1, `${item.title} is in your bag.`)} />)}</div>
    </section>}
    <RecentlyViewed except={product.id} />
    {!redirect && product.canBuy !== false && !product.askFirst && product.stock > 0 && sellsHere && <BuyBar watch={buyRow}>
      <span><strong>{chosen ? money(chosen.price, product.currency) : productPrice(product)}{perUnit(product, chosen)}</strong><small>{chosen ? attributes.map(a => chosen.attributes[a.name]).join(", ") : product.title}</small></span>
      {reason ? <button type="button" className="ms-primary" onClick={() => { const first = document.querySelector<HTMLElement>(".ms-options input:checked, .ms-options input:not(:disabled)"); first?.focus({ preventScroll: true }); document.querySelector(".ms-options")?.scrollIntoView({ block: "center", behavior: "instant" }); }}>Choose options</button>
        : <button type="button" className="ms-primary" disabled={busy || room <= 0} onClick={() => void add(false)}>{room <= 0 ? "All in your bag" : "Add to bag"}</button>}
    </BuyBar>}
    <ShopToast message={status} onClose={() => setStatus("")}>{isCompareMessage(status) ? <Link href="/shop/compare/">Compare</Link> : isSavedMessage(status) ? <Link href="/shop/saved/">See saved</Link> : status.includes("in your bag") || status.includes("to your bag") ? <Link href="/shop/bag/">View bag</Link> : null}</ShopToast>
  </div>;
}

/** M-181: files and videos the shop's staff put with the product. They open on their own page, so this one stays. */
function ProductLinks({ title, links }: { title: string; links: ShopLink[] }) {
  return <section className="shp-links"><h2>{title}</h2><ul>{links.map(link => <li key={link.url}><a href={link.url} target="_blank" rel="noopener noreferrer">{link.title} <span aria-hidden="true">↗</span><span className="ms-sr"> (opens in a new tab)</span></a>{link.kind && <small>{link.kind}</small>}</li>)}</ul></section>;
}

/** On phones, the price and the button stay within reach once the main button has scrolled away (M-144). */
function BuyBar({ watch, children }: { watch: RefObject<HTMLDivElement | null>; children: ReactNode }) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!watch.current || typeof IntersectionObserver === "undefined") return;
    // The phone's bottom bar and the install card cover the lowest part of the screen: buttons under them count as away.
    // Never while a finger is down: the bar would slide in over the button being pressed, and the press would count for neither.
    let down = false, next = false, lifted: ReturnType<typeof setTimeout>;
    const press = () => { clearTimeout(lifted); down = true; };
    const lift = () => { clearTimeout(lifted); lifted = setTimeout(() => { down = false; setAway(next); }); };
    const observer = new IntersectionObserver(entries => {
      next = entries[entries.length - 1].intersectionRatio < 1;
      // At once: drawn a moment later, it could still come after the finger.
      if (!down) flushSync(() => setAway(next));
    }, { rootMargin: "0px 0px -190px 0px", threshold: [0, .5, 1] });
    observer.observe(watch.current);
    document.addEventListener("pointerdown", press, true);
    for (const end of ["pointerup", "pointercancel"]) document.addEventListener(end, lift, true);
    return () => {
      observer.disconnect(); clearTimeout(lifted);
      document.removeEventListener("pointerdown", press, true);
      for (const end of ["pointerup", "pointercancel"]) document.removeEventListener(end, lift, true);
    };
  }, [watch]);
  return away ? <div className="shp-buybar" role="group" aria-label="Buy this product">{children}</div> : null;
}
