"use client";
import Link from "next/link";
import { Component, type ReactNode } from "react";
import { externalFor, flairocHref, permitted, productPrice, useCatalog, useMarket } from "./shop-catalog";
import { feedShopGroup, postShopSuggestions, productPath } from "./shop-helpers";
import { useProductImpressions } from "./product-impressions";
import "./v10-shop.css";

/** A shop problem must never take the feed or a post down with it: render nothing instead. */
class ShopQuiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

// v10's shop module in the feed and shop results in search (M-057), fed by the real
// shop catalogue. M-075: a group of 5 to 10 eligible items or none at all; items that
// share a word with the surrounding posts' hashtags come first; FLAIROC links are
// labelled, carry no price and open the product on FLAIROC in a new tab. M-077: a
// variable product shows "From GHS x" and opens its page, where options are chosen.
function FeedGroup({ domain, context }: { domain: string; context: string[] }) {
  const market = useMarket();
  const catalog = useCatalog();
  const impression = useProductImpressions("feed");
  const items = feedShopGroup(permitted(catalog.data, market, domain), externalFor(catalog.data, market, domain), context);
  if (!items.length) return null;
  return <aside className="ms-feed-module" aria-label="From the Matlao shop">
    <div><h2>From the Matlao shop</h2><Link href="/shop/">See more</Link></div>
    <div className="ms-rail">
      {items.map(item => item.kind === "matlao"
        ? <Link key={item.product.id} href={productPath(item.product.id)} ref={impression(item.product.id)}>
            {item.product.image ? <img alt={item.product.title} src={item.product.image} loading="lazy" width={128} height={128} /> : <span className="ms-noimage" aria-hidden="true" />}
            <strong>{item.product.title}</strong><small>{productPrice(item.product)}</small>
          </Link>
        : <a key={"flairoc-" + item.link.id} href={flairocHref(item.link.id, "feed", market)} target="_blank" rel="nofollow noopener noreferrer" className="ms-rail-external">
            <span className="ms-noimage ms-flairoc-tile" aria-hidden="true">FLAIROC</span>
            <strong>{item.link.title}</strong><small>FLAIROC · View on FLAIROC ↗<span className="ms-sr"> (opens in a new tab)</span></small>
          </a>)}
    </div>
    {catalog.data?.source === "sample" && <small>Sample products</small>}
  </aside>;
}
export function FeedShopRail({ domain = "Hair", context = [] }: { domain?: string; context?: string[] }) {
  return <ShopQuiet><FeedGroup domain={domain} context={context} /></ShopQuiet>;
}

/**
 * The post page's platform suggestion (M-075), after comments and services. Shown only
 * when official products share a word with the post's hashtags or caption, and worded as
 * Matlao's suggestion: it never says the creator used or recommends them.
 */
function PostShop({ post }: { post: { hashtags?: string[]; caption?: string } }) {
  const market = useMarket();
  const catalog = useCatalog();
  const impression = useProductImpressions("post");
  const items = postShopSuggestions(permitted(catalog.data, market), post);
  if (!items.length) return null;
  return <aside className="ms-feed-module ms-post-shop" aria-label="From the Matlao shop">
    <div><h2>From the Matlao shop</h2><Link href="/shop/">Visit the shop</Link></div>
    <p className="ms-fine">Suggested by Matlao for this topic. Not chosen or endorsed by the creator.</p>
    <div className="ms-rail">
      {items.map(p => <Link key={p.id} href={productPath(p.id)} ref={impression(p.id)}>
        {p.image ? <img alt={p.title} src={p.image} loading="lazy" width={128} height={128} /> : <span className="ms-noimage" aria-hidden="true" />}
        <strong>{p.title}</strong><small>{productPrice(p)}</small>
      </Link>)}
    </div>
  </aside>;
}
export function PostShopSuggestions({ post }: { post: { hashtags?: string[]; caption?: string } }) {
  return <ShopQuiet><PostShop post={post} /></ShopQuiet>;
}

export function ShopSearchResults({ query }: { query: string }) {
  const market = useMarket();
  const catalog = useCatalog();
  const impression = useProductImpressions("explore");
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const match = (s: string) => words.every(w => s.toLowerCase().includes(w));
  const items = permitted(catalog.data, market).filter(p => match([p.title, p.category, p.description, "Matlao shop"].join(" ")));
  const external = externalFor(catalog.data, market).filter(p => match([p.title, p.category, "FLAIROC"].join(" ")));
  if (!items.length && !external.length) return null;
  return <section className="ms-search">
    <h2>Shop results</h2>
    <div className="ms-rail">
      {items.map(p => <Link key={p.id} href={productPath(p.id)} ref={impression(p.id)}>
        {p.image ? <img src={p.image} width={125} height={125} alt={p.title} /> : <span className="ms-noimage" aria-hidden="true" />}
        <small>Matlao{p.sample ? " · Sample" : ""}</small><strong>{p.title}</strong><small>{productPrice(p)}</small>
      </Link>)}
    </div>
    {external.map(p => <p key={p.id}><a href={flairocHref(p.id, "explore", market)} target="_blank" rel="nofollow noopener noreferrer">{p.title} · View on FLAIROC ↗</a></p>)}
  </section>;
}
