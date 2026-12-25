import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { canAsk, findMakerHref, firstMessage, whatsappLink } from "../src/features/connected/ask-look.ts";
import { exploreHref } from "../src/features/connected/explore-href.ts";
import { showsOffer } from "../src/features/connected/install-rules.ts";

const read = (path: string) => readFileSync(new URL("../src/features/connected/" + path, import.meta.url), "utf8");
const author = { id: "a", displayName: "Esi Boateng" };

test("a look can be asked about when its maker takes messages or offers a service on it (M-173)", () => {
  assert.equal(canAsk({ author: { ...author, takesAsks: true } }), true);
  assert.equal(canAsk({ author }), false);
  assert.equal(canAsk({ author, ownOfferingKind: "service" }), true);
  assert.equal(canAsk({ author, ownOfferingKind: "product" }), false);
  assert.equal(canAsk({ author: { ...author, takesAsks: true }, visibility: "link" }), false);
  assert.match(firstMessage(author, "look"), /^Hi Esi, I would like this look\./);
});

test("WhatsApp opens the chat with the message and the look, and only at wa.me", () => {
  const link = new URL(whatsappLink("https://wa.me/233241234567", " How much? ", "https://matlao.com/post/?id=1&x=2"));
  assert.equal(link.origin + link.pathname, "https://wa.me/233241234567");
  assert.equal(link.searchParams.get("text"), "How much?\nhttps://matlao.com/post/?id=1&x=2");
  assert.throws(() => whatsappLink("https://example.com/1", "a", "b"));
});

test("when nobody can be asked, the button finds who does the look near it", () => {
  assert.equal(findMakerHref({ styleCategory: "Braids", place: { id: "p", name: "Osu", countryCode: "GH" } } as never), "/explore/?q=Braids%20Osu");
  assert.equal(findMakerHref({}), "/explore/");
});

test("the post page, the profile and the feed lead to the same form, and sign-in comes back to it", () => {
  const form = read("AskForLook.tsx");
  assert.match(form, /GuestActions to=\{path \+ "#ask"\}/);
  assert.match(form, /location\.hash !== "#ask"/);
  assert.match(read("Post.tsx"), /<AskForLook post=\{post\}/);
  assert.match(read("ProfilePortfolio.tsx"), /takesAsks && <AskPerson/);
  assert.match(read("Feed.tsx"), /postPath\(post\.id\) \+ "#ask"/);
});

test("the first screen states the promise once, as the page's heading, to visitors only", () => {
  assert.match(read("FirstScreen.tsx"), /<h1 id="fs-promise">/);
  assert.match(read("FirstScreen.tsx"), /action="\/explore\/" method="get"/);
  assert.match(read("Feed.tsx"), /\{welcome \? <h2 className="sf-sr">[^<]*<\/h2> : <h1 className="sf-sr">Matlao feed<\/h1>\}/);
});

test("price and home visits stay in the address only when they are on", () => {
  assert.equal(exploreHref({ q: "braids", area: "", domain: "hair", maxPrice: "200", home: true }), "/explore/?q=braids&maxPrice=200&home=1");
  assert.equal(exploreHref({ q: "", area: "", domain: "hair", maxPrice: "", home: false }), "/explore/");
});

test("the install offer waits until a person has looked at something", () => {
  const state = { now: 1, standalone: false, installedAt: null, hiddenUntil: null, online: true, pathname: "/" };
  assert.equal(showsOffer({ ...state, lookedAround: false }), false);
  assert.equal(showsOffer({ ...state, lookedAround: true }), true);
});
