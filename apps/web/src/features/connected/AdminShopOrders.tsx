"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ScrollRow } from "../../components/ScrollRow";
import { useResource } from "./resource";
import { hasDuty } from "./admin-sections";
import { AccountRequired, useSession } from "./session";
import { Problem } from "./Shell";
import { NotForYou } from "./AdminShop";
import { SHOWS, TASKS, dueWords, orderName, orderPath, ordersPath, standing, when, type AdminOrder, type ShopTask } from "./shop-work";
import { viewerScope } from "./social-scope";

// Admin > Shop > Orders (M-185): what waits for the shop's staff, longest waiting first. A row opens the order.
type View = { orders: AdminOrder[]; counts: Record<ShopTask | "waiting", number> };

export default function AdminShopOrders({ embedded: _ }: { embedded?: boolean }) {
  return <AccountRequired><Orders /></AccountRequired>;
}

function Orders() {
  const { session } = useSession();
  const allowed = hasDuty(session, "shop.orders");
  const router = useRouter();
  const query = useSearchParams();
  const find = query.get("find") ?? "";
  const asked = query.get("show") ?? "";
  const show = !find && SHOWS.includes(asked) ? asked : "";
  const [typed, setTyped] = useState(find);
  useEffect(() => setTyped(find), [find]);
  const search = new URLSearchParams(find ? { find } : show ? { show } : {}).toString();
  const result = useResource<View>(allowed ? "/api/admin/shop/orders" + (search ? "?" + search : "") : null, viewerScope(session));
  const orders = result.data?.orders;
  // Coming back from an order puts the reader on its row again.
  useEffect(() => { if (orders && location.hash.startsWith("#order-")) document.getElementById(location.hash.slice(1))?.focus(); }, [orders]);

  if (session && !allowed) return <NotForYou />;
  const counts = result.data?.counts;
  const todo = counts ? Object.entries(counts).reduce((sum, [kind, n]) => kind === "waiting" ? sum : sum + n, 0) : 0;
  const chips: [string, string, number | null][] = [["", "To do", counts ? todo : null], ...(Object.keys(TASKS) as (keyof typeof TASKS)[]).filter(kind => kind === show || counts?.[kind]).map(kind => [kind, TASKS[kind], counts?.[kind] ?? null] as [string, string, number | null]), ["all", "All orders", null]];
  return <div className="as-orders">
    <form className="as-find" role="search" onSubmit={event => { event.preventDefault(); router.push(ordersPath({ find: typed.trim() })); }}>
      <label htmlFor="as-find">Find an order</label>
      <input id="as-find" type="search" maxLength={80} placeholder="Order number or name" value={typed} onChange={event => setTyped(event.target.value)} />
      <button className="ct-button ct-button-soft" type="submit">Find</button>
    </form>
    <ScrollRow className="as-chips" aria-label="Which orders" itemsLabel="kinds of order">{chips.map(([kind, label, n]) => <Link key={kind} href={ordersPath({ show: kind })} aria-current={!find && kind === show ? "page" : undefined}>{label}{n !== null && <span>{n}</span>}</Link>)}</ScrollRow>
    {find && <p className="as-found">Orders that match “{find}”. <Link href="/admin/shop/">Back to what is to do</Link></p>}
    {result.error ? <Problem message={result.error} retry={result.reload} />
      : !orders ? <p className="ct-muted" role="status">Opening orders…</p>
        : !orders.length ? <p className="ct-admin-quiet">{find ? "No order matches. Try the number in the member’s notice, or part of their name." : show === "waiting" ? "Nothing is waiting to be collected." : show ? "Nothing here now." : "All done. No order waits for the shop."}</p>
          : <ul className="as-list">{orders.map(order => <li key={order.id}><Link id={"order-" + order.id} href={orderPath(order.id, { show, find })}>
            <span className={"as-task" + (order.task ? "" : " is-quiet")}>{standing(order)}</span>
            <strong>{orderName(order)} · {order.displayName}</strong>
            <span>{order.lines.map(line => `${line.quantity} × ${line.title}`).join(", ")}</span>
            <small>{order.due && <><b>{dueWords(order)}</b> · </>}{order.method === "pickup" ? "Pickup" : `${order.deliveryOption?.name ?? "Delivery"}, ${order.area}`} · ordered {when(order.createdAt)}{order.simulated ? " · practice order" : ""}</small>
          </Link></li>)}</ul>}
    {orders?.length === 100 && <p className="ct-muted">The first 100 are shown. Find an order by its number or name.</p>}
  </div>;
}
