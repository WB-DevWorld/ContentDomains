import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { OfferingSummary } from "../src/features/connected/contracts.ts";
import { bookingNote } from "../src/features/connected/offer-price.ts";
import { addedBy, attribution, calm, callName, firstWords, initialsOf, offersLabel, similarServices } from "../src/features/connected/offer-words.ts";

const read = (path: string) => readFileSync(new URL("../src/features/connected/" + path, import.meta.url), "utf8");
const owner = { id: "1", displayName: "Esi Mensah" };
const service = { id: "2", accountId: "1", kind: "service", name: "Knotless braids", owner } as OfferingSummary;
const price = { minor: 45000, currency: "GHS" };

test("words typed all in capitals are shown calmly, and nothing else is touched (M-220)", () => {
  assert.equal(calm("HAIR STYLING"), "Hair styling");
  assert.equal(calm("I BRAID ANY HAIR. I'LL COME TO OSU", ["Osu"]), "I braid any hair. I'll come to Osu");
  assert.equal(calm("VIP DJ FOR WEDDINGS"), "VIP DJ for weddings");
  for (const kept of ["Knotless braids", "iPhone repair", "DIY", "MC", ""]) assert.equal(calm(kept), kept);
});

test("a person is called by their first name, a business and a title in full", () => {
  assert.equal(callName(owner), "Esi");
  assert.equal(callName({ id: "1", displayName: "Crown Studio", organization: true }), "Crown Studio");
  assert.equal(callName({ id: "1", displayName: "Auntie Muni" }), "Auntie Muni");
  assert.equal(callName({ id: "1", displayName: "D. K. Owusu" }), "D. K. Owusu");
  for (const name of ["Crown Studio", "Beauty by Esi", "Ama & Daughters"]) assert.equal(callName({ id: "1", displayName: name }), name);
});

test("a row says whose service it is first, and who put it in the post when that is somebody else", () => {
  assert.deepEqual(attribution(service, "Esi Mensah"), ["By " + service.owner.displayName]);
  assert.deepEqual(attribution({ ...service, recommended: true }, "Ama Owusu"), ["By " + service.owner.displayName, "Recommended by Ama"]);
  assert.deepEqual(attribution({ ...service, recommended: true, paid: true }, "Crown Studio"), ["By " + service.owner.displayName, "Paid partnership with Crown Studio"]);
  assert.equal(initialsOf(" kojo  barber "), "KB");
});

test("the first message asks for what the post does not say", () => {
  assert.equal(firstWords({ ...service, price }), "Hi Esi, I’m interested in Knotless braids. When are you free?");
  assert.match(firstWords(service), /How much is it, and when are you free\?$/);
  assert.match(firstWords({ ...service, kind: "product" }), /Is it available\?$/);
});

test("the feed shows one line without a button, and the sheet keeps the reader's place", () => {
  assert.equal((read("Feed.tsx").match(/<OfferLine /g) ?? []).length, 1);
  assert.equal((read("Post.tsx").match(/<OfferLine /g) ?? []).length, 1);
  const line = read("OfferLine.tsx");
  // A real link for people without scripts and for a new tab; the sheet has a step of its own in the history.
  assert.match(line, /<a className="ct-offer-line" href=\{href\}/);
  assert.match(line, /history\.pushState\(/);
  assert.match(line, /addEventListener\("popstate"/);
  assert.match(line, /aria-label="Close"/);
  assert.match(read("offer.css"), /prefers-reduced-motion: no-preference/);
  // The post comes first: its conversation stands above the row, and the sheet leads back into it.
  const feed = read("Feed.tsx");
  assert.ok(feed.indexOf("<FeedConversation post={post} />") < feed.indexOf("<OfferLine "));
  // The photos of a post never stand for somebody else's service.
  assert.match(line, /attachment \|\| offering\.recommended \? undefined/);
});

test("a provider's own service on somebody else's post never says who made the look", () => {
  assert.deepEqual(addedBy({ owner: { id: "k", displayName: "Kojo Barber" }, place: { name: "Madina" } } as Parameters<typeof addedBy>[0]), ["Service from Kojo Barber", "Madina"]);
  assert.equal(similarServices({ count: 1, name: "Kojo Barber" }), "Similar services from Kojo Barber");
  assert.equal(similarServices({ count: 2, name: "Kojo Barber" }), "Similar services from Kojo Barber and 1 other");
  assert.equal(similarServices({ count: 4, name: "Kojo Barber" }), "Similar services from Kojo Barber and 3 others");
});

test("the booking fee names both ways when they differ, everywhere before booking", () => {
  const fees = { salonFeeBps: 1000, homeFeeBps: 2000, salonFeeMinor: 1500, homeFeeMinor: 3000, currency: "GHS" };
  const cost = { minor: 15000, currency: "GHS" };
  assert.equal(bookingNote(fees, cost), "GH₵15 to book at the salon, GH₵30 for a home visit. The rest at your appointment.");
  assert.equal(bookingNote({ ...fees, salonFeeMinor: 3000, homeFeeMinor: 1500 }, cost), "GH₵30 to book at the salon, GH₵15 for a home visit. The rest at your appointment.");
  assert.equal(bookingNote({ ...fees, homeFeeMinor: 15000 }, cost), "GH₵15 to book at the salon, the rest at your appointment. A home visit is paid in full when you book.");
  assert.equal(bookingNote({ ...fees, salonFeeMinor: 15000 }, cost), "GH₵30 to book a home visit, the rest at your appointment. A salon visit is paid in full when you book.");
  for (const one of [{ ...fees, homeFeeMinor: null }, { ...fees, homeFeeMinor: 1500 }]) assert.equal(bookingNote(one, cost), "GH₵15 to book, the rest at your appointment.");
  assert.equal(bookingNote({ ...fees, salonFeeMinor: null }, cost), "GH₵30 to book, the rest at your appointment.");
  assert.equal(bookingNote({ ...fees, homeFeeMinor: null }, { minor: 1500, currency: "GHS" }), "You pay the full price when you book.");
  // The profile card, the sheet and the post share one story; Explore has it on the button, the booking page before the choice.
  assert.match(read("Offerings.tsx"), /bookingNote\(fees, offering\.price\)/);
  assert.match(read("bookings-shared.tsx"), /lowest\.varies && "from "/);
  assert.equal((read("Book.tsx").match(/bookingNote\(/g) ?? []).length, 2);
});

test("the button on a profile names what is really there, and the heading it leads to says the same", () => {
  const product = { kind: "product" as const, price }, offered = { kind: "service" as const, price };
  assert.equal(offersLabel([offered]), "Services and prices");
  assert.equal(offersLabel([product, product]), "Products and prices");
  assert.equal(offersLabel([offered, product]), "Products, services and prices");
  assert.equal(offersLabel([{ kind: "service" }]), "Services", "no price is promised where none is given");
  assert.match(read("maker-page.tsx"), /href="#products">\{offersLabel\(offered\)\}/);
  assert.match(read("Offerings.tsx"), /offersLabel\(items\)/);
});

test("the next three free times stand on the card, from one read made only when the services are looked at", () => {
  assert.match(read("maker-page.tsx"), /times\.slice\(0, 3\)/);
  const offerings = read("Offerings.tsx");
  assert.equal((offerings.match(/profileBookingPath\(/g) ?? []).length, 1);
  assert.match(offerings, /useResource<BookingPage>\(looked && chosen/);
  assert.match(read("Post.tsx"), /shown=\{tab === "services"\}/);
});
