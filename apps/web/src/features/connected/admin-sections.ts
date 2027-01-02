import type { Session } from "./contracts";

// The one list of admin pages (M-101). The admin navigation, the Overview directory and
// any future "jump to" search all read this list, so a page is added in one place and
// appears everywhere with the same name, group and description. Groups follow the job a
// staff member is doing, not the code module behind the page (docs/design/07-ADMIN-DOCTRINE.md).
// Links show only to roles that can use them; the server checks the role again on every
// request, so hiding a link is convenience, never security.

type Caps = Session["capabilities"];
type Ctx = { caps: Caps; managed: boolean };

export type AdminPage = {
  href: string;
  /** Short noun label for the navigation. */
  label: string;
  /** One sentence for the Overview directory: what you can do there. */
  text: string;
  show: (ctx: Ctx) => boolean;
  /** Other paths that belong to this entry: the tabs of a combined page (AdminHub.tsx). */
  also?: string[];
  /** Which attention count (from /api/admin/summary) belongs on this page's link. */
  count?: "review" | "moderation" | "contact" | "bookings" | "placeUpdates" | "shop";
};
export type AdminGroup = { id: string; label: string; pages: AdminPage[] };

/** Does this person's staff role cover the work? The server checks again on every request (M-146). */
export function hasDuty(session: Session | null | undefined, duty: string) {
  return !!session?.capabilities.staffDuties?.includes(duty);
}
/** Staff whose role covers at least one queue counted by GET /api/admin/summary. */
export function hasQueue(session: Session | null | undefined) {
  return !!session?.capabilities.editorialReview || hasDuty(session, "shop.orders") || hasDuty(session, "bookings.view");
}
const duty = (name: string) => ({ caps }: Ctx) => !!caps.staffDuties?.includes(name);
const staff = ({ caps }: Ctx) => !!caps.editorialReview;
const admin = ({ caps }: Ctx) => !!caps.platformSettings;
const staffOrAdmin = ({ caps }: Ctx) => !!(caps.editorialReview || caps.platformSettings);

export const ADMIN_GROUPS: AdminGroup[] = [
  { id: "review", label: "Review and safety", pages: [
    { href: "/review-queue/", label: "Editorial review", count: "review", show: staff,
      text: "Posts waiting for review, reports, place requests and live posts that need an article." },
    { href: "/moderation/", label: "Moderation", count: "moderation", show: staff,
      text: "Flagged and reported posts, products, services, comments, profiles and messages." },
    { href: "/admin/contact/", label: "Contact", count: "contact", show: ctx => staffOrAdmin(ctx) || duty("contact.orders")(ctx),
      text: "Messages people send from Contact Matlao: answer members in Matlao, record email answers to visitors." },
  ] },
  { id: "people", label: "People", pages: [
    { href: "/admin/users/", label: "Users", show: admin,
      text: "Every account, who signs in to it, its plan and staff roles. Ask for a plan change, rename an account or clear a handle." },
    { href: "/admin/requests/", label: "Requests", show: ({ caps, managed }) => !!caps.platformSettings || (!!caps.accountManagement && !managed),
      text: "Plan changes, curated accounts, renames and cleared handles waiting for an admin." },
    { href: "/admin/insights/", label: "Insights", show: admin,
      text: "Members, activity, searches and where new members came from, against the period before." },
    { href: "/admin/search-to-visit/", label: "Search to visit", show: admin,
      text: "Each week from a search to a completed visit: where people stop, and whether makers answer and clients return." },
    { href: "/admin/questions/", label: "Questions", show: admin,
      text: "Quick questions members and visitors answer: the question bank, where each shows, on/off switches and the answers so far." },
    { href: "/admin/invites/", label: "Invites", show: admin,
      text: "Who can join, and where new members came from: invite codes, shared links and campaigns." },
    { href: "/admin/countries/", label: "Countries", show: admin,
      text: "Who can join from each country, and the currency members there see." },
    { href: "/curated-accounts/", label: "Curated accounts", show: ({ caps, managed }) => !!(caps.accountManagement || caps.platformSettings) && !managed,
      text: "Create curated accounts, change their plan and switch in. Account managers’ changes wait for an admin." },
  ] },
  { id: "money", label: "Money", pages: [
    { href: "/admin/plans/", label: "Plans", show: admin,
      text: "Plan prices, allowances and renewal rules. Changes apply to new payments." },
    { href: "/admin/shop/", label: "Shop", count: "shop", show: duty("shop.orders"),
      text: "What to do with each order, what members ask for and hidden products. Admins also turn the Shop on or off, everywhere or by country, and set where it sells, delivery and store fees." },
    { href: "/admin/wallet/", label: "Wallet", show: duty("wallet.view"),
      text: "Member credit for plans and promotions: balances and what Matlao owes as service." },
    { href: "/admin/bookings/", label: "Bookings", count: "bookings", show: duty("bookings.view"),
      text: "Booking fees, Matlao’s new-client fee, no-show reports and refunds." },
    { href: "/admin/promotions/", label: "Promotions", show: duty("promotions.view"),
      text: "Paid post promotion: review campaigns, suspend, settle and refund." },
    { href: "/admin/ads/", label: "Ads", show: duty("ads.review"),
      text: "Sponsor spots on Rankings, hub and category pages: floor prices, seasons, bidding, review and real traffic." },
    { href: "/admin/intelligence/", label: "Data & Intelligence", show: admin,
      text: "Insight plans for marketers, researchers and investors: prices, invoices and buyers, and the business pilot offer." },
    { href: "/admin/revenue/", label: "Revenue", show: duty("revenue.view"),
      text: "Verified plan and shop payments by day and currency, the shop funnel and FLAIROC clicks." },
  ] },
  { id: "content", label: "Content", pages: [
    { href: "/admin/articles/", label: "Articles", show: ({ caps }) => !!(caps.editorialReview || caps.accountManagement),
      text: "Live posts with no article, or one the AI writer did not write. Generate them one by one or in bulk." },
    { href: "/admin/research/", label: "Keywords and rankings", show: staff,
      text: "Keyword data from search trends and DataForSEO, AI writer keywords and sourced hairstyle rankings." },
    { href: "/admin/featured/", label: "Featured members", show: staff,
      text: "Max and Ultra allowances, and members staff choose to feature." },
    { href: "/admin/content-domains/", label: "Content domains", show: staffOrAdmin,
      text: "Which domains Studio offers, once a domain has its own style categories and rankings." },
    { href: "/admin/places/", label: "Places", show: admin, count: "placeUpdates",
      text: "Matlao’s list of towns and neighbourhoods, and the updates that wait for a decision." },
  ] },
  { id: "app", label: "App", pages: [
    { href: "/admin/install/", also: ["/admin/notifications/"], label: "Install and notifications", show: staffOrAdmin,
      text: "How Matlao reaches members’ phones and computers: the install offer and notifications." },
    { href: "/admin/limits/", label: "Limits", show: staffOrAdmin,
      text: "How often one account may post, comment, report, follow and more." },
  ] },
  { id: "system", label: "AI and system", pages: [
    { href: "/admin/settings/ai/", also: ["/admin/settings/articles/", "/admin/settings/keys/"], label: "AI", show: admin,
      text: "AI features and the monthly budget, the automatic article writer, and providers’ keys." },
    { href: "/admin/alerts/", label: "Alerts", show: admin,
      text: "What is wrong with Matlao now, who is told when something fails, and a test alert." },
    { href: "/admin/test-data/", label: "Test data", show: admin,
      text: "Load or remove sample accounts, posts and activity on staging." },
  ] },
];

export const ADMIN_HOME: AdminPage = { href: "/admin/", label: "Overview", show: () => true,
  text: "What needs a decision now, and every admin tool." };

/** Paths that show the admin navigation. */
export const ADMIN_PATHS = ["/admin", "/moderation", "/review-queue", "/curated-accounts", "/settings/articles"];
export function isAdminPath(pathname: string) {
  return ADMIN_PATHS.some(path => pathname === path || pathname.startsWith(path + "/"));
}

export function canSeeAdmin(session: Session | null | undefined) {
  const caps = session?.capabilities;
  return !!caps && !!(caps.editorialReview || caps.platformSettings || caps.accountManagement || caps.staffDuties?.length);
}

/** The groups and pages this session may see; empty groups are dropped. */
export function visibleGroups(session: Session | null | undefined): AdminGroup[] {
  if (!session || !canSeeAdmin(session)) return [];
  const ctx = { caps: session.capabilities, managed: !!session.account.managed };
  return ADMIN_GROUPS.map(group => ({ ...group, pages: group.pages.filter(page => page.show(ctx)) })).filter(group => group.pages.length);
}

/** The page whose href is the longest prefix of the path (so /admin/ only matches itself). */
export function currentPage(pathname: string, groups: AdminGroup[]): { group?: AdminGroup; page: AdminPage } | null {
  const here = pathname.endsWith("/") ? pathname : pathname + "/";
  let best: { group?: AdminGroup; page: AdminPage } | null = here === ADMIN_HOME.href ? { page: ADMIN_HOME } : null;
  let length = best ? ADMIN_HOME.href.length : 0;
  for (const group of groups) for (const page of group.pages) for (const href of [page.href, ...(page.also ?? [])])
    if (here.startsWith(href) && href.length > length) { best = { group, page }; length = href.length; }
  return best;
}
