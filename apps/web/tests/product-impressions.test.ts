import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IMPRESSION_BATCH, IMPRESSION_MS, IMPRESSION_RATIO, ImpressionQueue, isOfficialProduct } from "../src/features/connected/product-impressions.ts";
import { csvCell, revenueCsv, revenueCsvName } from "../src/features/connected/revenue-csv.ts";

// M-079: product impressions from official cards, and the revenue CSV.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

function harness(page = { key: "/shop/" }) {
  const sent: { url: string; body: any }[] = [];
  const pending: (() => void)[] = [];
  const queue = new ImpressionQueue({
    fetcher: (async (url: string, init: RequestInit) => { sent.push({ url, body: JSON.parse(String(init.body)) }); return new Response(null, { status: 400 }); }) as typeof fetch,
    page: () => page.key,
    timers: { set: fn => { pending.push(fn); return pending.length; }, clear: () => { pending.length = 0; } },
  });
  return { queue, sent, page, tick: () => { const run = pending.splice(0); run.forEach(fn => fn()); } };
}

test("impressions are official products only, once per product and surface per page view, batched", () => {
  assert.equal(IMPRESSION_RATIO, 0.5);
  assert.equal(IMPRESSION_MS, 1000);
  assert.ok(isOfficialProduct("woo-12") && isOfficialProduct("woo-12-34") && isOfficialProduct("sample-comb"));
  assert.equal(isOfficialProduct("flairoc:curl-20"), false);
  assert.equal(isOfficialProduct("curl-20"), false);
  const { queue, sent, page, tick } = harness();
  assert.equal(queue.add("flairoc:curl-20", "feed"), false, "FLAIROC is counted by its outbound redirect, never here");
  assert.equal(queue.add("woo-1", "shop"), true);
  assert.equal(queue.add("woo-1", "shop"), false);
  assert.equal(queue.add("woo-1", "feed"), true, "another surface on the same page counts separately");
  assert.equal(sent.length, 0, "gathered, not sent one by one");
  tick();
  assert.deepEqual(sent, [{ url: "/api/commerce/events", body: { events: [
    { kind: "product_impression", surface: "shop", product: "woo-1" }, { kind: "product_impression", surface: "feed", product: "woo-1" }] } }]);
  assert.equal(queue.add("woo-1", "shop"), false, "still the same page view");
  page.key = "/post/?id=2";
  assert.equal(queue.add("woo-1", "shop"), true, "a new page view counts again");
  for (let i = 0; i < IMPRESSION_BATCH * 2; i++) queue.add("woo-" + (100 + i), "feed");
  assert.equal(sent.length, 3, "a full batch is sent at once");
  assert.ok(sent.every(s => s.body.events.length <= IMPRESSION_BATCH));
});

test("a failing or missing endpoint never breaks the page", async () => {
  const throwing = new ImpressionQueue({ fetcher: (() => { throw new Error("offline"); }) as unknown as typeof fetch, page: () => "/" });
  throwing.add("woo-9", "shop"); throwing.flush();
  const rejecting = new ImpressionQueue({ fetcher: (() => Promise.reject(new Error("offline"))) as unknown as typeof fetch, page: () => "/" });
  rejecting.add("woo-9", "shop"); rejecting.flush();
  await new Promise(resolve => setTimeout(resolve, 10));
});

test("the shop, the feed group, Explore shop results and post suggestions watch their official cards", () => {
  const shop = read("../src/features/connected/Shop.tsx");
  const rails = read("../src/features/connected/ShopRails.tsx");
  assert.match(shop, /useProductImpressions\("shop"\)/);
  // M-144: the shelf's cards are ShopCard, which hands the watcher to its own <article>.
  assert.match(shop, /<ShopCard key=\{p\.id\}[^\n]*impression=\{impression\(p\.id\)\}/);
  assert.match(read("../src/features/connected/ShopParts.tsx"), /<article id=\{"item-" \+ product\.id\} ref=\{impression\}/);
  for (const surface of ["feed", "post", "explore"]) assert.match(rails, new RegExp(`useProductImpressions\\("${surface}"\\)`));
  assert.equal((rails.match(/ref=\{impression\(/g) ?? []).length, 3);
  // FLAIROC links carry no impression ref.
  assert.doesNotMatch(rails, /flairocHref\([^)]*\)[^>]*ref=\{impression/);
  assert.doesNotMatch(shop, /flairocHref\([^)]*\)[^>]*ref=\{impression/);
  const hook = read("../src/features/connected/product-impressions.ts");
  assert.match(hook, /new IntersectionObserver/);
  assert.match(hook, /document\.visibilityState === "visible"/);
  assert.equal((hook.match(/new IntersectionObserver/g) ?? []).length, 1, "one shared observer");
});

test("Admin > Revenue shows campaign money by day and downloads the report as CSV", () => {
  const page = read("../src/features/connected/AdminRevenue.tsx");
  assert.match(page, /Campaign money by day \(members\)/);
  assert.match(page, /Download CSV/);
  assert.match(page, /revenueCsv\(report\)/);
  assert.equal(csvCell('He said "hi", then left'), '"He said ""hi"", then left"');
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell("-5.00"), "-5.00");
  const report = {
    range: { from: "2026-12-01", to: "2026-12-31", timezone: "UTC" }, payments: { mode: "live", note: null },
    revenue: [{ currency: "GHS", plans: 40, goods: 145, delivery: 18, refunds: 45, net: 158 }],
    byDay: [{ day: "2026-12-10", currency: "GHS", plans: 40, goods: 0, delivery: 0, refunds: 0 }],
    simulated: [], excluded: [], held: [],
    flairoc: { note: "Clicks, not sales.", clicks: 1, byProduct: [{ product: "curl-20", title: "Curl, 20 inch", total: 1, surfaces: { feed: 1 } }] },
    funnel: { productImpressions: 9, productViews: 4, bagAdds: 2, checkoutStarts: 1, paidOrders: 1, simulatedPaidOrders: 0 },
    campaigns: { note: "n", rows: [{ bucket: "counted", currency: "GHS", campaigns: 2, paid: 35, refunded: 5, refundDue: 15, net: 30 }],
      byDay: [{ day: "2026-12-08", currency: "GHS", campaignsPaid: 0, refundsMade: 1, paid: 0, refunded: 5, net: -5 }] },
    costs: "Costs not recorded.",
  };
  const csv = revenueCsv(report);
  const lines = csv.split("\r\n");
  assert.ok(lines.includes("GHS,40.00,145.00,18.00,45.00,158.00"));
  assert.ok(lines.includes("Campaigns by day (members)"));
  assert.ok(lines.includes("2026-12-08,GHS,0,1,0.00,5.00,-5.00"));
  assert.ok(lines.includes('curl-20,"Curl, 20 inch",1'));
  assert.equal(revenueCsvName(report), "matlao-revenue-2026-12-01-to-2026-12-31.csv");
});
