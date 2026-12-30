import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { OfferingSummary } from "../src/features/connected/contracts.ts";
import { calm, callName, firstWords, invitation } from "../src/features/connected/offer-words.ts";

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

test("the invitation names the step that is really possible", () => {
  assert.equal(invitation({ ...service, price, bookable: true }), "Book with Esi");
  assert.equal(invitation({ ...service, price }), "Ask Esi");
  assert.equal(invitation(service), "Ask Esi for a price");
  assert.equal(invitation({ ...service, kind: "product", price }), "Ask Esi to buy");
  assert.equal(invitation(service, true), "Your service");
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
});
