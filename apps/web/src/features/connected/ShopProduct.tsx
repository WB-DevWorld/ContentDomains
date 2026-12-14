"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { money, productPrice, sellerName, storeHref, useMarket, type Bag, type Product, revealToast } from "./Shop";
import { addable, choiceReason, chosenVariation, initialChoice, optionState, productPath, sendProductView, type Choice } from "./shop-helpers";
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
  settings: { officialEnabled: boolean; officialCountries: string[]; deliveryCountries: string[]; pickupEnabled: boolean; pickupDesk: string; domains: string[]; countries: Record<string, string> };
  payments: { simulated: boolean; mode: string };
};

export default function ShopProduct() {
  const id = useSearchParams().get("id") ?? "";
  const { session } = useSession();
  const router = useRouter();
  const market = useMarket();
  const detail = useResource<Detail>(id ? "/api/shop/products/" + encodeURIComponent(id) : null, "shop");
  const bagResource = useResource<Bag>(session ? "/api/shop/bag" : null, viewerScope(session));
  const [bag, setBag] = useState<Bag | null>(null);
  const [photo, setPhoto] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const toastRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (status) revealToast(toastRef.current); }, [status]);
  // M-077: the options chosen on a variable product, and a variation photo shown until a thumbnail is picked.
  const [choice, setChoice] = useState<Choice>({});
  const [variationPhoto, setVariationPhoto] = useState<string | null>(null);
  useEffect(() => { setBag(bagResource.data ?? null); }, [bagResource.data]);
  useEffect(() => { setPhoto(0); setQuantity(1); setStatus(""); }, [id]);
  const product = detail.data?.product;
  const attributes = useMemo(() => product?.variable ? product.variationAttributes ?? [] : [], [product]);
  const variations = useMemo(() => product?.variable ? product.variations ?? [] : [], [product]);
  const selected = detail.data?.selected ?? null;
  useEffect(() => { setChoice(initialChoice(attributes, variations, selected)); }, [attributes, variations, selected]);
  const chosen = product?.variable ? chosenVariation(attributes, variations, choice) : null;
  const chosenImage = chosen?.image ?? null;
  useEffect(() => { setVariationPhoto(chosenImage); }, [chosenImage]);
  const loadedId = product?.id;
  useEffect(() => { if (loadedId) sendProductView(loadedId); }, [loadedId]);
  useEffect(() => { if (product) document.title = product.title + " · Matlao Shop"; }, [product]);

  const back = <Link href="/shop/" className="ms-back"><span aria-hidden="true">‹</span> Back to the shop</Link>;
  if (!id) return <div className="ms-shop ms-product-page">{back}<div className="ct-empty"><h1>Open a product from the shop.</h1><Link className="ct-button" href="/shop/">Go to the shop</Link></div></div>;
  if (detail.loading && !detail.data) return <div className="ms-shop ms-product-page">{back}<Loading text="Opening the product…" /></div>;
  if (detail.error) {
    const missing = /not offered|closed/i.test(detail.error);
    return <div className="ms-shop ms-product-page">{back}{missing
      ? <div className="ct-empty"><h1>This product isn’t available.</h1><p>{detail.error}</p><Link className="ct-button" href="/shop/">See the shop</Link></div>
      : <Problem message={detail.error} retry={detail.reload} />}</div>;
  }
  if (!detail.data || !product) return null;
  const { settings, related, payments } = detail.data;
  const images = product.images?.length ? product.images : product.image ? [{ src: product.image, alt: product.title }] : [];
  const current = variationPhoto ? { src: variationPhoto, alt: product.title } : images[Math.min(photo, images.length - 1)];
  const sellsHere = settings.officialEnabled && settings.officialCountries.includes(market) && settings.domains.includes("Hair");
  // A variable product is bought one variation at a time; until one is chosen nothing can be added.
  const reason = product.variable ? choiceReason(attributes, variations, choice) : null;
  const itemId = product.variable ? chosen?.id ?? null : product.id;
  const itemStock = product.variable ? chosen?.stock ?? 0 : product.stock;
  const inBag = itemId ? bag?.lines.find(l => l.productId === itemId)?.quantity ?? 0 : 0;
  const room = itemId && !reason ? addable(itemStock, inBag) : 0;
  const sku = chosen?.sku ?? product.sku;
  const specAttributes = (product.attributes ?? []).filter(a => !attributes.some(v => v.name === a.name));
  const amount = Math.max(1, Math.min(quantity, room || 1));
  const countryName = settings.countries[market] ?? market;
  const deliveryNames = settings.deliveryCountries.map(code => settings.countries[code] ?? code).join(", ");
  const pickup = settings.pickupEnabled && product.pickup;

  async function add(thenBag: boolean) {
    if (busy || !product || !itemId) return;
    if (!session) { setStatus("Sign in to use your bag."); return; }
    setBusy(true); setStatus("");
    try {
      const next = await api<Bag>("/api/shop/bag/" + encodeURIComponent(itemId), { method: "PUT", csrfToken: session.csrfToken, body: { quantity: inBag + amount } });
      setBag(next);
      setQuantity(1);
      if (thenBag) { router.push("/shop/#ms-bag"); return; }
      setStatus(`Added ${amount} × ${product.title}${chosen ? " (" + attributes.map(a => chosen.attributes[a.name]).join(", ") + ")" : ""} to your bag.`);
    } catch (error) { setStatus(errorText(error)); }
    finally { setBusy(false); }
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

  return <div className="ms-shop ms-product-page">
    {back}
    {payments.simulated && <p className="ms-preview">Staging preview: a v10 sample product with simulated payments. No money moves.</p>}
    <div className="ms-product">
      <section className="ms-gallery" aria-label="Product photos">
        {current ? <img src={current.src} alt={current.alt || product.title} width={800} height={800} /> : <div className="ms-noimage ms-gallery-empty" aria-hidden="true" />}
        {images.length > 1 && <div className="ms-thumbs" role="group" aria-label="Choose a photo">
          {images.map((image, index) => <button type="button" key={image.src + index} aria-pressed={!variationPhoto && index === photo} aria-label={`Photo ${index + 1} of ${images.length}`} onClick={() => { setPhoto(index); setVariationPhoto(null); }}>
            <img src={image.src} alt="" width={72} height={72} loading="lazy" />
          </button>)}
        </div>}
      </section>
      <section className="ms-product-info" aria-labelledby="ms-product-title">
        <small>{sellerName(product) || "Matlao"}{product.sample ? " · Sample" : ""} · {product.category}</small>
        <h1 id="ms-product-title">{product.title}</h1>
        <p className="ms-product-price" aria-live="polite"><strong>{chosen ? money(chosen.price) : productPrice(product)}</strong></p>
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
                  <span>{option}{state === "out" && <small> · out of stock</small>}{state === "none" && <span className="ms-sr"> (not sold with your other choices)</span>}</span>
                </label>;
              })}
            </div>
          </fieldset>)}
          {Object.keys(choice).length > 0 && attributes.some(a => a.options.length > 1) && <button type="button" className="ms-linkish" onClick={() => { setChoice(initialChoice(attributes, variations, null)); setStatus(""); }}>Clear choices</button>}
        </div>}
        {product.store?.mode === "redirect"
          ? <div className="ms-buy-row"><a className="ms-primary" href={storeHref(product.id, "shop")} target="_blank" rel="noopener noreferrer">Buy on {product.store.label} <span aria-hidden="true">↗</span><span className="ms-sr"> (opens in a new tab)</span></a></div>
          : product.stock <= 0
          ? <p className="ms-stock ms-stock-out" role="status">Out of stock. It can’t be added to the bag right now.</p>
          : !sellsHere
            ? <p className="ms-stock" role="status">The official shop doesn’t sell in {countryName}. Change your shopping country on the <Link href="/shop/">shop page</Link>.</p>
            : <>
              {reason
                ? <p className={"ms-stock ms-stock-choose" + (/out of stock/.test(reason) ? " ms-stock-out" : "")} role="status">{reason}</p>
                : <p className="ms-stock" role="status">{product.variable && itemStock < 10 ? `${itemStock} left` : "In stock"}{inBag ? ` · ${inBag} in your bag` : ""}</p>}
              <div className="ms-buy-row">
                <div className="ms-stepper" role="group" aria-label="Quantity">
                  <button type="button" disabled={busy || amount <= 1} aria-label="One fewer" onClick={() => setQuantity(amount - 1)}>−</button>
                  <span aria-live="polite">{amount}</span>
                  <button type="button" disabled={busy || amount >= room} aria-label="One more" onClick={() => setQuantity(amount + 1)}>+</button>
                </div>
                <button type="button" disabled={busy || room <= 0} onClick={() => void add(false)}>{!reason && itemId && room <= 0 ? "All in your bag" : "Add to bag"}</button>
                <button type="button" className="ms-primary" disabled={busy || room <= 0} onClick={() => void add(true)}>Buy now</button>
              </div>
              {!session && <p className="ms-fine"><Link href="/account/">Sign in</Link> to use your bag and buy.</p>}
            </>}
        <button type="button" className="ms-share" onClick={() => void share()}>Share</button>
        <div ref={toastRef} role="status" aria-live="polite" className={status ? "ms-toast" : ""}>{status}{status === "Sign in to use your bag." && <> <Link href="/account/">Sign in</Link></>}</div>
        <section className="ms-receive" aria-label="Pickup and delivery">
          <h2>Getting your order</h2>
          {pickup ? <p><strong>Pickup</strong> at the {settings.pickupDesk}, once the goods are paid.</p> : <p><strong>Pickup</strong> is not offered for this item.</p>}
          {settings.deliveryCountries.length > 0 && <p><strong>Delivery</strong> to {deliveryNames}. You pay for the goods first; the shop then quotes delivery, which you pay separately. Nothing is dispatched until both are paid, and declining the quote cancels the order with a full goods refund.</p>}
        </section>
        {product.details && product.details !== product.description && <section className="ms-details"><h2>Details</h2>{product.details.split("\n").map((line, index) => <p key={index}>{line}</p>)}</section>}
        {(specAttributes.length > 0 || sku || Boolean(product.categories?.length)) && <dl className="ms-specs">
          {specAttributes.map(a => <div key={a.name}><dt>{a.name}</dt><dd>{a.options.join(", ")}</dd></div>)}
          {Boolean(product.categories?.length) && <div><dt>Category</dt><dd>{product.categories!.map((c, i) => <span key={c}>{i > 0 && ", "}<Link href={"/shop/?category=" + encodeURIComponent(c)}>{c}</Link></span>)}</dd></div>}
          {sku && <div><dt>SKU</dt><dd>{sku}</dd></div>}
        </dl>}
      </section>
    </div>
    {related.length > 0 && <section className="ms-related" aria-labelledby="ms-related-title">
      <div className="ms-heading"><h2 id="ms-related-title">More in {product.category}</h2></div>
      <div className="ms-products">
        {related.map(p => <article key={p.id}>
          <Link href={productPath(p.id)} className="ms-card-link">
            {p.image ? <img src={p.image} alt={p.title} width={400} height={400} loading="lazy" /> : <div className="ms-noimage" aria-hidden="true" />}
            <div><small>{p.category}</small><h3>{p.title}</h3><strong>{productPrice(p)}</strong></div>
          </Link>
        </article>)}
      </div>
    </section>}
  </div>;
}
