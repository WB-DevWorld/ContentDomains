"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { ScrollRow } from "../../components/ScrollRow";
import { useAdminSummary } from "./AdminNav";
import { hasDuty } from "./admin-sections";
import { useSession } from "./session";

// One admin page made of closely related settings (M-101, doctrine principle 7). The hub
// owns the page title and a row of tabs; each tab keeps its own URL, so old links and
// bookmarks still open the right part. Tab bodies render with `embedded`, which drops
// their own page title and keeps their one-paragraph explanation.

type Tab = { href: string; label: string; admin?: true; count?: "orders" | "requests" };
type Hub = { eyebrow: string; title: string; intro: string; tabs: Tab[] };

export const ADMIN_HUBS = {
  ai: { eyebrow: "Admin settings", title: "AI",
    intro: "Everything Matlao spends on AI: which features run, the monthly budget, who writes articles and the providers’ keys. Every change is recorded under your name.",
    tabs: [
      { href: "/admin/settings/ai/", label: "Features and costs" },
      { href: "/admin/settings/articles/", label: "Automatic articles" },
      { href: "/admin/settings/keys/", label: "Keys" },
    ] },
  reach: { eyebrow: "Admin", title: "Install and notifications",
    intro: "How Matlao reaches members’ phones and computers: the offer to install the app, and the notifications it sends.",
    tabs: [
      { href: "/admin/install/", label: "App install" },
      { href: "/admin/notifications/", label: "Notifications" },
    ] },
  shop: { eyebrow: "Admin", title: "Shop",
    intro: "Open an order to see what to do now and what comes after it. What you do is recorded under your name.",
    tabs: [
      { href: "/admin/shop/", label: "Orders", count: "orders" },
      { href: "/admin/shop/requests/", label: "What members ask for", count: "requests" },
      { href: "/admin/shop/hidden/", label: "Hidden products" },
      { href: "/admin/shop/availability/", label: "Availability", admin: true },
      { href: "/admin/shop/settings/", label: "Settings", admin: true },
    ] },
} satisfies Record<string, Hub>;
export type AdminHubId = keyof typeof ADMIN_HUBS;

export function AdminHub({ hub, here, children }: { hub: AdminHubId; here: string; children: ReactNode }) {
  const { session } = useSession();
  const page: Hub = ADMIN_HUBS[hub];
  const shop = useAdminSummary().data?.shop;
  const waiting = (tab: Tab) => !shop || !tab.count ? 0 : tab.count === "requests" ? shop.requests : shop.total - shop.requests;
  const caps = session?.capabilities;
  const allowed = hub === "ai" ? !!caps?.platformSettings : hub === "shop" ? hasDuty(session, "shop.orders") : !!(caps?.editorialReview || caps?.platformSettings);
  // Without access the tab body shows its own "not available" message.
  if (!allowed) return <>{children}</>;
  return <div className="ct-page ct-admin-hub">
    <header className="ct-heading"><div><span className="ct-eyebrow">{page.eyebrow}</span><h1>{page.title}</h1><p>{page.intro}</p></div></header>
    <ScrollRow className="ct-admin-hub-tabs" aria-label={page.title} itemsLabel="sections">
      {page.tabs.filter(tab => !tab.admin || caps?.platformSettings).map(tab => <Link key={tab.href} href={tab.href} aria-current={tab.href === here ? "page" : undefined}>{tab.label}{waiting(tab) > 0 && <span className="ct-admin-count" aria-label={`${waiting(tab)} waiting`}>{waiting(tab)}</span>}</Link>)}
    </ScrollRow>
    <div className="ct-admin-hub-body">{children}</div>
  </div>;
}

/** The tab body's own heading: a page title on its own, one paragraph inside a hub. */
export function AdminHeading({ embedded, eyebrow, title, children, actions }: { embedded?: boolean; eyebrow: string; title: string; children: ReactNode; actions?: ReactNode }) {
  if (embedded) return <div className="ct-admin-hub-intro"><p>{children}</p>{actions}</div>;
  return <header className="ct-heading"><div><span className="ct-eyebrow">{eyebrow}</span><h1>{title}</h1><p>{children}</p></div>{actions}</header>;
}
