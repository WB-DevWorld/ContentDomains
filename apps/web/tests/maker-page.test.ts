import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { slotText } from "../src/features/connected/booking-words.ts";
import { bookPath, chosenTime, linkKeyOf, makerPagePath, nextFreeTime, rememberedLinkKey, rememberLinkKey } from "../src/features/connected/maker-link.ts";
import { ViewQueue } from "../src/features/connected/view-beacon.ts";

// M-202: one page a stylist can share, on the address their profile already has.
const read = (name: string) => readFileSync(new URL("../src/features/connected/" + name, import.meta.url), "utf8");
const id = "3f1c2b9e-8d4a-4c7b-9e2f-1a2b3c4d5e6f";
const seller = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
const key = "k".repeat(24);

test("the shared link is the readable profile address, with the maker's own link key when they take bookings", () => {
  assert.match(makerPagePath({ id: seller, displayName: "Ama Braids" }, null), /^\/people\/ama-braids-[0-9a-z]{25}\/$/);
  assert.match(makerPagePath({ id: seller, displayName: "Ama Braids" }, key), new RegExp(`^/people/ama-braids-[0-9a-z]{25}/\\?book=${key}$`));
  assert.equal(linkKeyOf(key), key);
  for (const wrong of [null, "", "short", "a b".repeat(10), "<script>alert(1)</script>", "x".repeat(65)]) assert.equal(linkKeyOf(wrong), null, String(wrong));
});

test("Book carries the maker's link and the chosen time, and only a time that is still ahead", () => {
  const offering = { id, accountId: seller };
  assert.equal(bookPath(offering), "/book/?offering=" + id);
  const full = new URL(bookPath(offering, { linkKey: key, at: "2027-01-05T14:00:00.000Z" }), "https://matlao.example").searchParams;
  assert.deepEqual([full.get("offering"), full.get("seller"), full.get("key"), full.get("at")], [id, seller, key, "2027-01-05T14:00:00.000Z"]);
  const now = Date.parse("2027-01-05T10:00:00Z");
  assert.equal(chosenTime("2027-01-05T14:00:00.000Z", now)?.toISOString(), "2027-01-05T14:00:00.000Z");
  for (const wrong of [null, "", "tomorrow", "2027-01-05", "2027-13-45T14:00:00Z", "2027-01-05T09:00:00Z"]) assert.equal(chosenTime(wrong, now), null, String(wrong));
});

test("free times are written on the seller's clock, the same words on every device", () => {
  assert.equal(slotText("2026-12-29T14:00:00.000Z", "Africa/Accra"), "Tue 29 Dec, 14:00");
  assert.equal(slotText("2026-12-31T23:30:00.000Z", "Africa/Lagos"), "Fri 1 Jan, 00:30");
  assert.equal(slotText("2027-09-05T08:00:00.000Z", "Africa/Accra"), "Sun 5 Sep, 08:00");
  assert.equal(nextFreeTime({ times: { a: ["2027-01-06T08:00:00.000Z"], b: ["2027-01-05T14:00:00.000Z", "2027-01-07T08:00:00.000Z"] } }), "2027-01-05T14:00:00.000Z");
  assert.equal(nextFreeTime({ times: {} }), null);
  assert.equal(nextFreeTime(null), null);
});

test("a client who opens a look first still came by the maker's link, for that maker and that tab only", () => {
  const kept = new Map<string, string>();
  (globalThis as any).sessionStorage = { getItem: (name: string) => kept.get(name) ?? null, setItem: (name: string, value: string) => { kept.set(name, value); } };
  try {
    rememberLinkKey(seller, key);
    assert.equal(rememberedLinkKey(seller), key);
    assert.equal(rememberedLinkKey(id), null);
  } finally { delete (globalThis as any).sessionStorage; }
  assert.equal(rememberedLinkKey(seller), null, "no storage: nothing is remembered and nothing fails");
  assert.doesNotMatch(read("maker-link.ts"), /localStorage/);
});

test("the page reads its four parts side by side, and the web server sends the same four to a visitor", () => {
  const page = read("ProfilePage.tsx"), profile = read("ProfilePortfolio.tsx");
  for (const path of ["profilePagePath", "profileOfferingsPath", "profileBookingPath", "profileReviewsPath"]) {
    assert.ok(page.includes(path + "(id)"), path);
    assert.ok(profile.includes(path + "(accountId), viewerScope(session))"), path);
  }
  const offerings = read("Offerings.tsx");
  const list = offerings.slice(offerings.indexOf("export function ProfileOfferings"));
  assert.doesNotMatch(list, /useResource|<BookingOptions /, "no part waits for another");
});

test("someone who offers something leads with looks, then prices, then reviews; everyone else keeps their collections first", () => {
  const profile = read("ProfilePortfolio.tsx");
  const view = profile.slice(profile.indexOf("return <div className=\"ct-portfolio\">"));
  assert.match(view, /\{maker \? <MakerLooks posts=\{profile\.posts\} \/> : collectionsBlock\}/);
  assert.ok(view.indexOf("<MakerLooks") < view.indexOf("<ProfileOfferings") && view.indexOf("<ProfileOfferings") < view.indexOf("<SellerReviews") && view.indexOf("<SellerReviews") < view.indexOf("{maker && collectionsBlock}"));
  assert.doesNotMatch(read("maker-page.tsx"), /wa\.me|phone|whatsappLink|WhatsappNumber/i, "a number is never shown on a page (M-178)");
});

test("a share is reported once, with the page's own account and nothing else", () => {
  const sent: any[] = [];
  const queue = new ViewQueue({ fetcher: (async (_url: string, init: any) => { sent.push(JSON.parse(init.body)); return new Response("{}"); }) as any, page: () => "/me/", timers: { set: () => 1, clear: () => undefined } });
  assert.equal(queue.add("profile_shared", seller, "profile"), true);
  assert.equal(queue.add("profile_shared", seller, "profile"), false);
  queue.flush();
  assert.deepEqual(sent, [{ events: [{ name: "profile_shared", subject: seller, surface: "profile" }] }]);
});
