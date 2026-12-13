"use client";
import Link from "next/link";
import { externalFor, flairocHref, money, permitted, useCatalog, useMarket } from "./Shop";
import "./v10-shop.css";

// v10's shop module in the feed and shop results in search (M-057), fed by the real
// shop catalogue. The rail appears only when at least five products are on sale.
export function FeedShopRail({ domain = "Hair" }: { domain?: string }) {
  const market = useMarket();
  const catalog = useCatalog();
  const items = permitted(catalog.data, market, domain);
  if (items.length < 5) return null;
  return <aside className="ms-feed-module" aria-label="Official Matlao shop">
    <div><h2>From the Matlao shop</h2><Link href="/shop/">See more</Link></div>
    <div className="ms-rail">
      {items.slice(0, 10).map(p => <Link key={p.id} href={"/shop/#item-" + p.id}>
        {p.image ? <img alt={p.title} src={p.image} loading="lazy" width={128} height={128} /> : <span className="ms-noimage" aria-hidden="true" />}
        <strong>{p.title}</strong><small>{money(p.price)}</small>
      </Link>)}
    </div>
    {catalog.data?.source === "sample" && <small>Sample products</small>}
  </aside>;
}

export function ShopSearchResults({ query }: { query: string }) {
  const market = useMarket();
  const catalog = useCatalog();
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const match = (s: string) => words.every(w => s.toLowerCase().includes(w));
  const items = permitted(catalog.data, market).filter(p => match([p.title, p.category, p.description, "Matlao shop"].join(" ")));
  const external = externalFor(catalog.data, market).filter(p => match([p.title, p.category, "FLAIROC"].join(" ")));
  if (!items.length && !external.length) return null;
  return <section className="ms-search">
    <h2>Shop results</h2>
    <div className="ms-rail">
      {items.map(p => <Link key={p.id} href={"/shop/#item-" + p.id}>
        {p.image ? <img src={p.image} width={125} height={125} alt={p.title} /> : <span className="ms-noimage" aria-hidden="true" />}
        <small>Matlao{p.sample ? " · Sample" : ""}</small><strong>{p.title}</strong><small>{money(p.price)}</small>
      </Link>)}
    </div>
    {external.map(p => <p key={p.id}><a href={flairocHref(p.id, "explore", market)} target="_blank" rel="noopener noreferrer">{p.title} · View on FLAIROC ↗</a></p>)}
  </section>;
}
