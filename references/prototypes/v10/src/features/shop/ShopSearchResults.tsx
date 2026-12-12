"use client";
import Link from "next/link";
import {
  externalIn,
  externalProducts,
  marketConfig,
  money,
  permittedProducts,
} from "./catalog";
import { useMarket } from "./useMarket";
import "./shop.css";
export function ShopSearchResults({ query }: { query: string }) {
  const market = useMarket(),
    words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const match = (s: string) => words.every((w) => s.toLowerCase().includes(w));
  const items = permittedProducts(market).filter((p) =>
    match([p.title, p.category, p.description, "Matlao shop"].join(" ")),
  );
  const external = externalIn(market)
    ? externalProducts.filter(
        (p) =>
          marketConfig().externalCategories.includes(p.category) &&
          match([p.title, p.category, "FLAIROC"].join(" ")),
      )
    : [];
  if (!items.length && !external.length) return null;
  return (
    <section className="ms-search">
      <h2>Shop results</h2>
      <div className="ms-rail">
        {items.map((p) => (
          <Link key={p.id} href={"/shop/#item-" + p.id}>
            <img
              src={"/media/shop/" + p.image + ".webp"}
              width={125}
              height={125}
              alt={p.title}
            />
            <small>Matlao · Sample</small>
            <strong>{p.title}</strong>
            <small>{money(p.price)}</small>
          </Link>
        ))}
      </div>
      {external.map((p) => (
        <p key={p.id}>
          <a href={p.url} target="_blank" rel="noopener noreferrer">
            {p.title} · View on FLAIROC ↗
          </a>
        </p>
      ))}
    </section>
  );
}
