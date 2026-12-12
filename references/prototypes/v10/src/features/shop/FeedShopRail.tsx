"use client";
import Link from "next/link";
import { officialIn, permittedProducts, money } from "./catalog";
import { useMarket } from "./useMarket";
import "./shop.css";
export function FeedShopRail({ domain = "Hair" }: { domain?: string }) {
  const market = useMarket(),
    items = permittedProducts(market, domain);
  if (!officialIn(market, domain) || items.length < 5) return null;
  return (
    <aside className="ms-feed-module" aria-label="Official Matlao shop">
      <div>
        <h2>From the Matlao shop</h2>
        <Link href="/shop/">See more</Link>
      </div>
      <div className="ms-rail">
        {items.slice(0, 10).map((p) => (
          <Link key={p.id} href={"/shop/#item-" + p.id}>
            <img
              alt={p.title}
              src={"/media/shop/" + p.image + ".webp"}
              loading="lazy"
              width={128}
              height={128}
            />
            <strong>{p.title}</strong>
            <small>{money(p.price)}</small>
          </Link>
        ))}
      </div>
      <small>Sample products</small>
    </aside>
  );
}
