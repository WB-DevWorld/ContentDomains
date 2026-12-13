"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { money, useMarket, type Bag, type Product } from "./Shop";
import { addable, productPath, sendProductView } from "./shop-helpers";
import "./v10-shop.css";

// An official product's page (M-075): /shop/product/?id=woo-123. Everything shown comes
// from WooCommerce through GET /api/shop/products/:id; nothing is added here. FLAIROC
// products never have a page: they open on FLAIROC.
type Detail = {
  product: Product;
  related: Product[];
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
  useEffect(() => { setBag(bagResource.data ?? null); }, [bagResource.data]);
  useEffect(() => { setPhoto(0); setQuantity(1); setStatus(""); }, [id]);
  const product = detail.data?.product;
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
  const current = images[Math.min(photo, images.length - 1)];
  const sellsHere = settings.officialEnabled && settings.officialCountries.includes(market) && settings.domains.includes("Hair");
  const inBag = bag?.lines.find(l => l.productId === product.id)?.quantity ?? 0;
  const room = addable(product.stock, inBag);
  const amount = Math.max(1, Math.min(quantity, room || 1));
  const countryName = settings.countries[market] ?? market;
  const deliveryNames = settings.deliveryCountries.map(code => settings.countries[code] ?? code).join(", ");
  const pickup = settings.pickupEnabled && product.pickup;

  async function add(thenBag: boolean) {
    if (busy || !product) return;
    if (!session) { setStatus("Sign in to use your bag."); return; }
    setBusy(true); setStatus("");
    try {
      const next = await api<Bag>("/api/shop/bag/" + encodeURIComponent(product.id), { method: "PUT", csrfToken: session.csrfToken, body: { quantity: inBag + amount } });
      setBag(next);
      setQuantity(1);
      if (thenBag) { router.push("/shop/#ms-bag"); return; }
      setStatus(`Added ${amount} × ${product.title} to your bag.`);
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
          {images.map((image, index) => <button type="button" key={image.src + index} aria-pressed={index === photo} aria-label={`Photo ${index + 1} of ${images.length}`} onClick={() => setPhoto(index)}>
            <img src={image.src} alt="" width={72} height={72} loading="lazy" />
          </button>)}
        </div>}
      </section>
      <section className="ms-product-info" aria-labelledby="ms-product-title">
        <small>Matlao{product.sample ? " · Sample" : ""} · {product.category}</small>
        <h1 id="ms-product-title">{product.title}</h1>
        <p className="ms-product-price"><strong>{money(product.price)}</strong></p>
        {product.description && <p>{product.description}</p>}
        {product.stock <= 0
          ? <p className="ms-stock ms-stock-out" role="status">Out of stock. It can’t be added to the bag right now.</p>
          : !sellsHere
            ? <p className="ms-stock" role="status">The official shop doesn’t sell in {countryName}. Change your shopping country on the <Link href="/shop/">shop page</Link>.</p>
            : <>
              <p className="ms-stock">In stock{inBag ? ` · ${inBag} in your bag` : ""}</p>
              <div className="ms-buy-row">
                <div className="ms-stepper" role="group" aria-label="Quantity">
                  <button type="button" disabled={busy || amount <= 1} aria-label="One fewer" onClick={() => setQuantity(amount - 1)}>−</button>
                  <span aria-live="polite">{amount}</span>
                  <button type="button" disabled={busy || amount >= room} aria-label="One more" onClick={() => setQuantity(amount + 1)}>+</button>
                </div>
                <button type="button" disabled={busy || room <= 0} onClick={() => void add(false)}>{room <= 0 ? "All in your bag" : "Add to bag"}</button>
                <button type="button" className="ms-primary" disabled={busy || room <= 0} onClick={() => void add(true)}>Buy now</button>
              </div>
              {!session && <p className="ms-fine"><Link href="/account/">Sign in</Link> to use your bag and buy.</p>}
            </>}
        <button type="button" className="ms-share" onClick={() => void share()}>Share</button>
        <div role="status" aria-live="polite" className={status ? "ms-toast" : ""}>{status}{status === "Sign in to use your bag." && <> <Link href="/account/">Sign in</Link></>}</div>
        <section className="ms-receive" aria-label="Pickup and delivery">
          <h2>Getting your order</h2>
          {pickup ? <p><strong>Pickup</strong> at the {settings.pickupDesk}, once the goods are paid.</p> : <p><strong>Pickup</strong> is not offered for this item.</p>}
          {settings.deliveryCountries.length > 0 && <p><strong>Delivery</strong> to {deliveryNames}. You pay for the goods first; the shop then quotes delivery, which you pay separately. Nothing is dispatched until both are paid, and declining the quote cancels the order with a full goods refund.</p>}
        </section>
        {product.details && product.details !== product.description && <section className="ms-details"><h2>Details</h2>{product.details.split("\n").map((line, index) => <p key={index}>{line}</p>)}</section>}
        {(Boolean(product.attributes?.length) || product.sku || Boolean(product.categories?.length)) && <dl className="ms-specs">
          {product.attributes?.map(a => <div key={a.name}><dt>{a.name}</dt><dd>{a.options.join(", ")}</dd></div>)}
          {Boolean(product.categories?.length) && <div><dt>Category</dt><dd>{product.categories!.map((c, i) => <span key={c}>{i > 0 && ", "}<Link href={"/shop/?category=" + encodeURIComponent(c)}>{c}</Link></span>)}</dd></div>}
          {product.sku && <div><dt>SKU</dt><dd>{product.sku}</dd></div>}
        </dl>}
      </section>
    </div>
    {related.length > 0 && <section className="ms-related" aria-labelledby="ms-related-title">
      <div className="ms-heading"><h2 id="ms-related-title">More in {product.category}</h2></div>
      <div className="ms-products">
        {related.map(p => <article key={p.id}>
          <Link href={productPath(p.id)} className="ms-card-link">
            {p.image ? <img src={p.image} alt={p.title} width={400} height={400} loading="lazy" /> : <div className="ms-noimage" aria-hidden="true" />}
            <div><small>{p.category}</small><h3>{p.title}</h3><strong>{money(p.price)}</strong></div>
          </Link>
        </article>)}
      </div>
    </section>}
  </div>;
}
