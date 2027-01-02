import type { IconName } from "@/components/Icon";

/**
 * Every member destination, in one list. The account menu and the phone's More sheet are both
 * drawn from it, so a page has one name and one place wherever a person looks (M-154).
 * Visitors see only what works without an account, so not Saved posts.
 */
export type MenuLink = { href: string; label: string; icon: IconName };
export type MenuGroup = { id: "you" | "create" | "money" | "discover"; title: string; links: MenuLink[] };
/** `sales`: what is sold where this person is (M-235); everything when it is left out. */
export type MenuViewer = { plan: string; managed: boolean; sales?: readonly string[] } | null;

const PROFILE: MenuLink = { href: "/me/", label: "Profile", icon: "user" };
const SAVED: MenuLink = { href: "/saved/", label: "Saved posts", icon: "saved" };
const DISCOVER: MenuGroup = { id: "discover", title: "Discover", links: [
  { href: "/people/", label: "People", icon: "makers" },
  { href: "/collections/", label: "Collections", icon: "collection" },
  { href: "/shop/", label: "Shop", icon: "bag" },
  { href: "/domains/", label: "Fields of inspiration", icon: "grid" },
] };

/** `shop`: whether this person has a Shop (M-218). Without it nothing in the menu says there is one. */
export function menuGroups(viewer: MenuViewer, shop: boolean): MenuGroup[] {
  return everyGroup(viewer).map(group => shop ? group : { ...group, links: group.links.filter(link => !link.href.startsWith("/shop/")) });
}
function everyGroup(viewer: MenuViewer): MenuGroup[] {
  if (!viewer) return [DISCOVER];
  // Curated accounts can't hold a plan, sell or buy. They can book a service.
  const own = !viewer.managed;
  const sold = (sale: string) => viewer.sales?.includes(sale) ?? true;
  return [
    { id: "you", title: "You", links: [PROFILE, SAVED] },
    { id: "create", title: "Create and sell", links: [
      { href: "/library/", label: "Media library", icon: "studio" },
      ...(own ? [{ href: "/listings/", label: "Your products and services", icon: "bag" } as const] : []),
      ...(sold("promotions") ? [{ href: "/promote/", label: "Promote a post", icon: "discover" } as const] : sold("ads") ? [{ href: "/promote/sponsor/", label: "Sponsor a page", icon: "discover" } as const] : []),
      { href: "/bookings/", label: "Bookings", icon: "check" },
      { href: "/insights/", label: "Insights", icon: "rankings" },
    ] },
    { id: "money", title: "Plan and money", links: [
      ...(own ? [{ href: "/plans/", label: viewer.plan !== "Free" ? "Manage membership" : sold("plans") ? "Upgrade" : "Membership", icon: "plus" } as const] : []),
      { href: "/wallet/", label: "Wallet", icon: "book" },
      ...(own ? [{ href: "/shop/orders/", label: "Your orders", icon: "activity" } as const] : []),
    ] },
    DISCOVER,
  ];
}

/** Not a page: InstallMenuItem draws it in both menus, and only until Matlao is installed. */
export const INSTALL_ENTRY = { label: "Install Matlao", icon: "plus" } as const;

/** The phone's More sheet leaves out what its bottom bar already shows. */
export function sheetGroups(viewer: MenuViewer, barPaths: readonly string[], shop: boolean): MenuGroup[] {
  return menuGroups(viewer, shop).map(group => ({ ...group, links: group.links.filter(link => !barPaths.includes(link.href)) })).filter(group => group.links.length > 0);
}
