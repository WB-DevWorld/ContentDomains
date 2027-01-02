import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ADMIN_GROUPS, currentPage, hasQueue, isAdminPath, visibleGroups } from "../src/features/connected/admin-sections.ts";

// M-101: one list of admin pages, grouped by job, filtered by role.
const session = (caps: Record<string, boolean>, managed = false) => ({
  account: { id: "a", displayName: "Staff", kind: "personal", plan: "Free", managed },
  user: { id: "u", displayName: "Staff" }, csrfToken: "x",
  capabilities: { publishing: true, media: true, enquiries: true, commerce: false, promotions: false, organizationManagement: false, ...caps },
}) as any;

test("every admin page appears exactly once, with a label and a sentence", () => {
  const hrefs = ADMIN_GROUPS.flatMap(group => group.pages.map(page => page.href));
  assert.equal(new Set(hrefs).size, hrefs.length);
  assert.ok(ADMIN_GROUPS.length <= 7, "keep the groups few enough to scan");
  for (const group of ADMIN_GROUPS) for (const page of group.pages) {
    assert.ok(page.label.length <= 26, page.label);
    assert.match(page.text, /\.$/);
    assert.ok(isAdminPath(page.href), `${page.href} must show the admin navigation`);
  }
});

test("each app/admin page and staff queue has a navigation entry", () => {
  const hrefs = new Set(ADMIN_GROUPS.flatMap(group => group.pages.flatMap(page => [page.href, ...(page.also ?? [])])));
  for (const href of ["/admin/users/", "/admin/plans/", "/admin/shop/", "/admin/revenue/", "/admin/insights/", "/admin/search-to-visit/", "/admin/invites/", "/admin/wallet/", "/admin/promotions/", "/moderation/", "/review-queue/",
    "/admin/articles/", "/admin/research/", "/admin/featured/", "/admin/content-domains/", "/admin/install/", "/admin/notifications/", "/admin/limits/", "/admin/places/", "/curated-accounts/",
    "/admin/settings/ai/", "/admin/settings/keys/", "/admin/settings/articles/", "/admin/alerts/", "/admin/test-data/"]) assert.ok(hrefs.has(href), href);
});

test("roles see only their pages; empty groups disappear", () => {
  assert.deepEqual(visibleGroups(null), []);
  assert.deepEqual(visibleGroups(session({})), []);
  const moderator = visibleGroups(session({ editorialReview: true })).map(group => group.id);
  assert.ok(moderator.includes("review"));
  assert.ok(!moderator.includes("system"));
  // M-146: finance, campaigns and shop staff see only the pages their duties cover.
  const pages = (...staffDuties: string[]) => visibleGroups(session({ staffDuties } as any)).flatMap(group => group.pages.map(page => page.href));
  assert.deepEqual(pages("shop.orders", "contact.orders"), ["/admin/contact/", "/admin/shop/"]);
  assert.deepEqual(pages("promotions.view", "promotions.review", "ads.review"), ["/admin/promotions/", "/admin/ads/"]);
  assert.deepEqual(pages("revenue.view", "wallet.view", "bookings.view", "promotions.view"), ["/admin/wallet/", "/admin/bookings/", "/admin/promotions/", "/admin/revenue/"]);
  assert.deepEqual(pages(), []);
  const manager = visibleGroups(session({ accountManagement: true }));
  // M-109: account managers follow their own requests for curated accounts.
  assert.deepEqual(manager.flatMap(group => group.pages.map(page => page.href)), ["/admin/requests/", "/curated-accounts/", "/admin/articles/"]);
  // Inside a curated account, Curated accounts is hidden.
  assert.ok(!visibleGroups(session({ accountManagement: true }, true)).some(group => group.pages.some(page => page.href === "/curated-accounts/")));
});

test("the current page is the longest matching link, and Overview matches only itself", () => {
  const groups = visibleGroups(session({ editorialReview: true, platformSettings: true }));
  assert.equal(currentPage("/admin", groups)?.page.label, "Overview");
  assert.equal(currentPage("/admin/settings/keys", groups)?.page.label, "AI");
  assert.equal(currentPage("/admin/notifications/", groups)?.page.label, "Install and notifications");
  assert.equal(currentPage("/admin/settings/keys", groups)?.group?.id, "system");
  assert.equal(currentPage("/review-queue/", groups)?.group?.id, "review");
});

test("the Overview reads the same list and leads with waiting work", () => {
  const home = readFileSync(new URL("../src/features/connected/AdminHome.tsx", import.meta.url), "utf8");
  assert.match(home, /visibleGroups\(session\)/);
  assert.match(home, /Needs a decision/);
  assert.match(home, /All clear/);
});

test("combined pages keep every old URL as a tab, and the switch lives with the writer", () => {
  const hub = readFileSync(new URL("../src/features/connected/AdminHub.tsx", import.meta.url), "utf8");
  for (const href of ["/admin/settings/ai/", "/admin/settings/articles/", "/admin/settings/keys/", "/admin/install/", "/admin/notifications/"]) {
    assert.ok(hub.includes(`href: "${href}"`), href);
    const route = href.replace(/^\/admin\//, "").replace(/\/$/, "");
    assert.match(readFileSync(new URL(`../src/app/admin/${route}/page.tsx`, import.meta.url), "utf8"), /<AdminHub hub="(ai|reach)" here="[^"]+"><\w+ embedded \/><\/AdminHub>/);
  }
  const articles = readFileSync(new URL("../src/features/connected/ArticleSettings.tsx", import.meta.url), "utf8");
  const keys = readFileSync(new URL("../src/features/connected/AiKeys.tsx", import.meta.url), "utf8");
  assert.match(articles, /<AutoArticlesSwitch \/>/);
  assert.doesNotMatch(keys, /auto-articles/);
});

test("M-215: messages and bookings that wait are counted, safety above everything", () => {
  const counted = ADMIN_GROUPS.flatMap(group => group.pages).filter(page => page.count).map(page => page.href);
  assert.deepEqual(counted, ["/review-queue/", "/moderation/", "/admin/contact/", "/admin/shop/", "/admin/bookings/", "/admin/places/"]);
  // The summary is asked for exactly by staff the API answers.
  assert.equal(hasQueue(null), false);
  assert.equal(hasQueue(session({})), false);
  assert.equal(hasQueue(session({ staffDuties: ["promotions.view", "ads.review"] } as any)), false);
  assert.equal(hasQueue(session({ editorialReview: true })), true);
  for (const duty of ["shop.orders", "bookings.view"]) assert.equal(hasQueue(session({ staffDuties: [duty] } as any)), true, duty);
  const home = readFileSync(new URL("../src/features/connected/AdminHome.tsx", import.meta.url), "utf8");
  assert.ok(home.indexOf("Safety messages to answer") > 0 && home.indexOf("Safety messages to answer") < home.indexOf("ordersPath({ show: task })"));
});

test("group headings and the pages under them look different, and both can be read (staff testing, issue 33)", () => {
  const css = readFileSync(new URL("../src/features/connected/admin.css", import.meta.url), "utf8");
  const colours = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  const rule = (selector: string) => css.split("\n").find(line => line.startsWith(selector + " {")) ?? "";
  const heading = rule(".ct-admin-side h2, .ct-admin-panel h2"), item = rule(".ct-admin-side section a, .ct-admin-panel section a");
  const size = (text: string) => Number(/font-size: ([\d.]+)rem/.exec(text)?.[1]);
  assert.ok(size(heading) >= 0.75 && size(item) > size(heading));
  assert.match(item, /margin-left: 10px/);
  assert.match(rule(".ct-admin-side section, .ct-admin-panel section"), /border-top: 1px solid/);
  const light = (name: string) => {
    const [r, g, b] = new RegExp(`--${name}: #(..)(..)(..);`).exec(colours)!.slice(1).map(part => parseInt(part, 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const ink of ["muted", "ink", "plum"]) assert.ok((light("panel") + 0.05) / (light(ink) + 0.05) >= 4.5, ink + " on the menu's background");
  assert.match(heading, /var\(--muted\)/);
  assert.match(item, /var\(--color-text-primary\)/);
});

test("Moderation says only what is true: a report can be closed without a reason, a change cannot be made without one", () => {
  const queue = readFileSync(new URL("../src/features/connected/ModerationQueue.tsx", import.meta.url), "utf8");
  assert.match(queue, /Review content that was reported, flagged or hidden\. Every change needs a reason, and every decision is recorded\./);
});
