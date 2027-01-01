"use client";
import Link from "next/link";
import { hasQueue, visibleGroups } from "./admin-sections";
import { TASKS, ordersPath, type ShopTask } from "./shop-work";
import { useAdminSummary, type AdminSummary } from "./AdminNav";
import { AccountRequired, useSession } from "./session";

// Admin Overview (M-025, rebuilt by M-101). It leads with work: how many things wait for
// a staff decision in each queue. Below that, every admin tool in the same groups and
// words as the navigation (admin-sections.ts), so nothing is reachable only one way.
export default function AdminHome() {
  return <AccountRequired><Home /></AccountRequired>;
}

const ORDERS = Object.fromEntries(Object.entries(TASKS).map(([task, label]) => [task, label.charAt(0).toLowerCase() + label.slice(1)])) as Record<ShopTask, string>;
type Queue = { href: string; label: string; count: number };
function queues(summary: AdminSummary): Queue[] {
  const { review: r, moderation, contact, bookings, shop, placeUpdates } = summary;
  return [
    // Somebody may be in danger, so these stand above everything else (M-215).
    ...(contact ? [{ href: "/admin/contact/", label: "Safety messages to answer", count: contact.safety }] : []),
    ...(shop ? [...Object.entries(shop.orders).map(([task, count]) => ({ href: ordersPath({ show: task }), label: task === "momo" ? "Orders: MoMo payment to check" : "Orders: " + ORDERS[task as ShopTask], count })), { href: "/admin/shop/requests/", label: "Things members ask the shop for", count: shop.requests }] : []),
    ...(bookings ? [{ href: "/admin/bookings/", label: "Bookings: reports, payments and refunds", count: bookings.total }] : []),
    ...(contact ? [{ href: "/admin/contact/", label: contact.safety ? "Other messages to answer" : "Messages to answer", count: contact.total - contact.safety }] : []),
    ...(!r || !moderation ? [] : [
    { href: "/review-queue/", label: "Posts to review", count: r.posts },
    { href: "/review-queue/", label: "Post reports", count: r.reports },
    { href: "/moderation/", label: "Moderation", count: moderation.total },
    { href: "/moderation/", label: "Requests for another review", count: r.appeals },
    { href: "/review-queue/", label: "Place requests", count: r.places },
    { href: "/review-queue/", label: "Articles to write", count: r.articles },
    { href: "/review-queue/", label: "Service requests", count: r.services },
    ]),
    ...(placeUpdates ? [{ href: "/admin/places/", label: "Updates of the place list to check", count: placeUpdates.total }] : []),
  ];
}

function Home() {
  const { session } = useSession();
  const groups = visibleGroups(session);
  const { data: summary } = useAdminSummary();
  if (!groups.length) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  const review = hasQueue(session);
  const waiting = summary ? queues(summary).filter(queue => queue.count > 0) : [];
  return <div className="ct-page ct-admin-home">
    <header className="ct-heading"><div><span className="ct-eyebrow">Matlao staff</span><h1>Admin</h1><p>Start with what needs a decision. Everything else is grouped below and in the menu.</p></div></header>
    {review && <section className="ct-admin-attention" aria-labelledby="admin-attention">
      <h2 id="admin-attention">Needs a decision</h2>
      {!summary ? <p className="ct-admin-quiet" role="status">Counting…</p>
        : waiting.length === 0 ? <p className="ct-admin-quiet">All clear. Nothing is waiting for staff right now.</p>
        : <ul>{waiting.map(queue => <li key={queue.label}><Link href={queue.href}><strong>{queue.count}</strong><span>{queue.label}</span></Link></li>)}</ul>}
    </section>}
    <div className="ct-admin-directory">
      {groups.map(group => <section key={group.id} aria-labelledby={`admin-dir-${group.id}`}>
        <h2 id={`admin-dir-${group.id}`}>{group.label}</h2>
        <ul>{group.pages.map(page => <li key={page.href}><Link href={page.href}><strong>{page.label}</strong><span>{page.text}</span></Link></li>)}</ul>
      </section>)}
    </div>
  </div>;
}
