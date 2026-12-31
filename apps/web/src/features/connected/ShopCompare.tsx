"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Icon from "@/components/Icon";
import { useResource } from "./resource";
import { ReviewSummary } from "./Reviews";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { useViewerKey } from "./use-viewer-key";
import { Loading, Problem } from "./Shell";
import { productPrice, sellerName, type Bag, type Product } from "./shop-catalog";
import { ShopBar, ShopPhoto, photoSizes, useCompared, useGuestBag } from "./ShopParts";
import { compareRows } from "./shop-compare";
import { perUnit } from "./shop-facts";
import { categoryName, productPath } from "./shop-helpers";
import { COMPARE_LIMIT, setCompared } from "./shop-local";

/** On a product's page: keeps it for comparing, on this device only. */
export function CompareProduct({ product, say }: { product: Pick<Product, "id" | "title">; say: (message: string) => void }) {
  const chosen = useCompared();
  const on = chosen.includes(product.id);
  // The control that was pressed gives way to another one, which then takes the focus.
  const pressed = useRef(false);
  const add = useRef<HTMLButtonElement>(null);
  const open = useRef<HTMLAnchorElement>(null);
  useEffect(() => { if (pressed.current) { pressed.current = false; (on ? open.current : add.current)?.focus({ preventScroll: true }); } }, [on]);
  function toggle() {
    if (!on && chosen.length >= COMPARE_LIMIT) { say(`You can compare ${COMPARE_LIMIT} products. Remove one from Compare first.`); return; }
    if (!setCompared(product.id, !on)) { say("This device couldn’t keep your choice."); return; }
    pressed.current = true;
    const count = chosen.length + (on ? -1 : 1);
    say(on ? `${product.title} is out of Compare.` : count === 1 ? "Added to Compare. Add another product to see them side by side." : `Added to Compare: ${count} products.`);
  }
  return on ? <>
    <Link ref={open} className="ms-share" href="/shop/compare/"><Icon name="check" size={18} />In Compare</Link>
    <button type="button" className="ms-share" onClick={toggle}>Remove from Compare</button>
  </> : <button ref={add} type="button" className="ms-share" onClick={toggle}>Compare</button>;
}
export const isCompareMessage = (message: string) => message.startsWith("Added to Compare") || message.startsWith("You can compare");

/** One line of the table. On a phone there is no room for a column of names, so each product's value carries the name itself (EA-263). */
function CompareLine({ name, products, children }: { name: string; products: Product[]; children: (product: Product, at: number) => ReactNode }) {
  return <tr><th scope="row"><span>{name}</span></th>{products.map((product, at) => <td key={product.id}><span className="shp-compare-name" aria-hidden="true">{name}</span>{children(product, at)}</td>)}</tr>;
}

type Answer = { products: Product[]; reviews: Record<string, { count: number; average: number | null }>; missing: string[]; incomplete: boolean };

/** /shop/compare/: up to four products side by side. */
export default function ShopCompare() {
  return <CompareFor key={useViewerKey()} />;
}
function CompareFor() {
  const { session } = useSession();
  const chosen = useCompared();
  const [message, setMessage] = useState("");
  const answer = useResource<Answer>(chosen.length ? "/api/shop/compare?ids=" + chosen.map(encodeURIComponent).join(",") : null, "shop");
  const bag = useResource<Bag>(session ? "/api/shop/bag" : null, viewerScope(session));
  const guest = useGuestBag();
  const count = (session ? bag.data?.lines ?? [] : guest).reduce((sum, line) => sum + line.quantity, 0);
  // After one is removed the rest stay on screen, whatever the new read does.
  const [held, setHeld] = useState<Answer | null>(null);
  useEffect(() => { if (answer.data) setHeld(answer.data); }, [answer.data]);
  const data = answer.data ?? held;
  const heading = useRef<HTMLHeadingElement>(null);
  const products = (data?.products ?? []).filter(product => chosen.includes(product.id));
  const missing = (data?.missing ?? []).filter(id => chosen.includes(id));
  const rows = compareRows(products);
  const remove = (id: string, title: string) => { setCompared(id, false); setMessage(`${title} is out of Compare.`); heading.current?.focus({ preventScroll: true }); };
  const dropMissing = () => { missing.forEach(id => setCompared(id, false)); setMessage("Products no longer offered are out of Compare."); heading.current?.focus({ preventScroll: true }); };
  const body = () => {
    if (!chosen.length) return <div className="shp-empty"><h2>Nothing to compare yet</h2><p>Open a product and choose Compare. Add up to {COMPARE_LIMIT} to see their prices, options and reviews side by side.</p><Link className="ms-primary" href="/shop/">Browse the shop</Link></div>;
    if (answer.error && !products.length) return <Problem message={answer.error} retry={answer.reload} />;
    if (!data) return <Loading text="Opening your comparison…" />;
    return <>
      {missing.length > 0 && <p role="status">{data.incomplete ? "Some products’ shop can’t be reached just now." : missing.length === 1 ? "One product you chose is no longer offered." : `${missing.length} products you chose are no longer offered.`} <button type="button" className="ms-linkish" onClick={() => data.incomplete ? answer.reload() : dropMissing()}>{data.incomplete ? "Try again" : "Remove"}</button></p>}
      {products.length > 0 && <div className="shp-compare" role="region" aria-label="Comparison table" tabIndex={0}><table style={{ "--products": products.length } as CSSProperties}>
        <thead><tr><th scope="col"><span className="ms-sr">Detail</span></th>{products.map(product => <th key={product.id} scope="col">
          <Link href={productPath(product.id)}><ShopPhoto src={product.image} sizes={photoSizes(product, product.image)} shown="200px" category={product.category} /><span>{product.title}</span></Link>
          <button type="button" className="ms-linkish" aria-label={"Remove " + product.title + " from Compare"} onClick={() => remove(product.id, product.title)}><Icon name="x" size={16} />Remove</button>
        </th>)}</tr></thead>
        <tbody>
          <CompareLine name="Price" products={products}>{product => <><strong>{productPrice(product)}</strong>{perUnit(product)}</>}</CompareLine>
          <CompareLine name="Reviews" products={products}>{product => <>{product.store?.mode === "redirect" ? "Not reviewed on Matlao" : <ReviewSummary summary={data.reviews[product.id] ?? { count: 0, average: null }} />}</>}</CompareLine>
          <CompareLine name="Availability" products={products}>{product => <>{product.stock > 0 ? "In stock" : "Sold out"}</>}</CompareLine>
          <CompareLine name="Sold by" products={products}>{product => <>{sellerName(product) || "Matlao"}{product.store?.mode === "redirect" && ", on its own site"}</>}</CompareLine>
          <CompareLine name="Category" products={products}>{product => <>{categoryName(product.category) || "Not stated"}</>}</CompareLine>
          {rows.map(row => <CompareLine key={row.name} name={row.name} products={products}>{(_, at) => row.values[at] || "Not stated"}</CompareLine>)}
        </tbody>
      </table></div>}
      {products.length === 1 && <p>Add another product to see them side by side. <Link href="/shop/">Browse the shop</Link></p>}
    </>;
  };
  return <div className="ms-shop shp-shop">
    <ShopBar current="compare" count={count} />
    <div className="ms-heading"><h1 ref={heading} tabIndex={-1}>Compare products</h1></div>
    <p className="ms-sr" role="status">{message}</p>
    {body()}
  </div>;
}
