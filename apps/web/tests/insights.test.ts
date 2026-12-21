import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { VIEW_BATCH, VIEW_MS, ViewQueue } from "../src/features/connected/view-beacon.ts";

// M-125: post and profile views, and the Insights pages.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const POST = "11111111-1111-4111-8111-111111111111";
const PERSON = "22222222-2222-4222-8222-222222222222";

function harness(page = { key: "/post/?id=1" }) {
  const sent: { url: string; body: any }[] = [];
  const pending: (() => void)[] = [];
  const queue = new ViewQueue({
    fetcher: (async (url: string, init: RequestInit) => { sent.push({ url, body: JSON.parse(String(init.body)) }); return new Response(null, { status: 400 }); }) as typeof fetch,
    page: () => page.key,
    timers: { set: fn => { pending.push(fn); return pending.length; }, clear: () => { pending.length = 0; } },
  });
  return { queue, sent, page, tick: () => { const run = pending.splice(0); run.forEach(fn => fn()); } };
}

test("views are uuids only, once per subject per page view, batched to /api/events", () => {
  assert.equal(VIEW_MS, 1000);
  const { queue, sent, page, tick } = harness();
  assert.equal(queue.add("post_viewed", "not-an-id", "post"), false);
  assert.equal(queue.add("post_viewed", POST, "post"), true);
  assert.equal(queue.add("post_viewed", POST, "post"), false);
  assert.equal(queue.add("profile_viewed", PERSON, "profile"), true);
  assert.equal(sent.length, 0);
  tick();
  assert.deepEqual(sent, [{ url: "/api/events", body: { events: [
    { name: "post_viewed", subject: POST, surface: "post" }, { name: "profile_viewed", subject: PERSON, surface: "profile" }] } }]);
  page.key = "/post/?id=2";
  assert.equal(queue.add("post_viewed", POST, "post"), true, "a new page view counts again");
  for (let i = 0; i < VIEW_BATCH * 2; i++) queue.add("post_viewed", `33333333-3333-4333-8333-${String(i).padStart(12, "0")}`, "feed");
  assert.equal(sent.length, 3, "a full batch is sent at once");
});

test("the post page and other people's profiles count views; owners' own views are skipped", () => {
  const post = read("../src/features/connected/Post.tsx");
  assert.match(post, /useView\("post_viewed", post && !owner && post.status === "published" && !post.visibility \? post.id : null, "post"\)/);
  const profile = read("../src/features/connected/ProfilePortfolio.tsx");
  assert.match(profile, /useView\("profile_viewed", profile && !owner && session\?\.account\.id !== profile\.account\.id/);
});

test("Insights pages: member page from the account page, admin page in the admin list, no viewer names", () => {
  assert.match(read("../src/features/connected/Account.tsx"), /href="\/insights\/"><strong>Your insights<\/strong>/);
  assert.match(read("../src/features/connected/admin-sections.ts"), /href: "\/admin\/insights\/", label: "Insights", show: admin/);
  const member = read("../src/features/connected/Insights.tsx");
  assert.match(member, /\/api\/insights\?days=/);
  assert.match(member, /never shows you who viewed them/);
  assert.match(member, /view.locked \? <Ladder/, "Free sees the plan ladder, not numbers");
  assert.match(member, /href="\/plans\/">See plans/);
  assert.match(member, /options={view.access.periods}/, "periods come from the plan");
  assert.match(read("../src/features/connected/AdminInsights.tsx"), /\/api\/admin\/insights\?days=/);
  assert.match(read("../src/features/connected/AdminInsights.tsx"), /api\("\/api\/admin\/insights\/tiers", \{ method: "PUT"/, "admins change the tiers (M-050)");
  assert.match(read("../src/app/insights/page.tsx"), /robots: \{ index: false/);
});
