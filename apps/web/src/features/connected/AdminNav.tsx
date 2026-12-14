"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "./session";
import { ScrollRow } from "../../components/ScrollRow";

// Admin and operator pages share one compact navigation (M-041). Links appear only for
// the roles that can use them; the server checks the role again on every request.
export const ADMIN_PATHS = ["/admin", "/moderation", "/review-queue", "/curated-accounts", "/settings/articles"];
export function isAdminPath(pathname: string) {
  return ADMIN_PATHS.some(path => pathname === path || pathname.startsWith(path + "/"));
}

export function AdminNav() {
  const pathname = usePathname();
  const { session } = useSession();
  const caps = session?.capabilities;
  if (!caps || !(caps.editorialReview || caps.platformSettings || caps.accountManagement)) return null;
  const links = [
    { href: "/admin/", label: "Overview", show: true },
    { href: "/admin/users/", label: "Users", show: caps.platformSettings },
    { href: "/admin/requests/", label: "Requests", show: caps.platformSettings || (caps.accountManagement && !session?.account.managed) },
    { href: "/admin/plans/", label: "Plans", show: caps.platformSettings },
    { href: "/admin/shop/", label: "Shop", show: caps.platformSettings },
    { href: "/admin/revenue/", label: "Revenue", show: caps.platformSettings },
    { href: "/admin/invites/", label: "Invites", show: caps.platformSettings },
    { href: "/admin/wallet/", label: "Wallet", show: caps.platformSettings },
    { href: "/admin/promotions/", label: "Promotions", show: caps.editorialReview || caps.platformSettings },
    { href: "/moderation/", label: "Moderation", show: caps.editorialReview },
    { href: "/review-queue/", label: "Editorial review", show: caps.editorialReview },
    { href: "/admin/articles/", label: "Articles", show: caps.editorialReview || caps.accountManagement },
    { href: "/admin/research/", label: "Keywords", show: caps.editorialReview },
    { href: "/admin/featured/", label: "Featured", show: caps.editorialReview },
    { href: "/admin/install/", label: "App install", show: caps.editorialReview || caps.platformSettings },
    { href: "/admin/notifications/", label: "Notifications", show: caps.editorialReview || caps.platformSettings },
    { href: "/admin/limits/", label: "Limits", show: caps.editorialReview || caps.platformSettings },
    { href: "/admin/places/", label: "Places", show: caps.platformSettings },
    { href: "/curated-accounts/", label: "Curated accounts", show: (caps.accountManagement || caps.platformSettings) && !session?.account.managed },
    { href: "/admin/settings/ai/", label: "AI and costs", show: caps.platformSettings },
    { href: "/admin/settings/keys/", label: "Keys", show: caps.platformSettings },
    { href: "/admin/settings/articles/", label: "Article writer", show: caps.platformSettings },
    { href: "/admin/test-data/", label: "Test data", show: caps.platformSettings },
  ].filter(link => link.show);
  const here = pathname.endsWith("/") ? pathname : pathname + "/";
  const current = links.filter(link => here.startsWith(link.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return <nav className="ct-admin-nav" aria-label="Admin"><div>
    <span className="ct-admin-label">Admin</span>
    <ScrollRow className="ct-admin-links" itemsLabel="admin pages">
      {links.map(link => <Link key={link.href} href={link.href} aria-current={link.href === current ? "page" : undefined}>{link.label}</Link>)}
    </ScrollRow>
  </div></nav>;
}
