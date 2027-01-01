import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { beforeSend } from "../src/features/analytics/site-stats.ts";
import { sourceFromUrl } from "../src/features/connected/referral.ts";
import { readPublic } from "../src/features/connected/link-preview.ts";
import { postPhotoPath } from "../src/features/connected/media-selection.ts";
import { feedRequest, postPath, profilePath } from "../src/features/connected/mode.ts";
import { exploreChoice, explorePath, FIRST_FEED_PATH, peoplePath } from "../src/features/connected/page-paths.ts";
import { addressWords, idFromAddress, idToCode, lookAddress, pageOfPath, personAddress } from "../src/features/connected/readable-path.ts";
import { keepsAfterFailure, mustAskAgain } from "../src/features/connected/resource-cache.ts";
import { factsJson, postFacts, productFacts, profileFacts } from "../src/features/connected/structured-data.ts";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const id = "3f1c2b9e-8d4a-4c7b-9e2f-1a2b3c4d5e6f";
const authorId = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
const origin = "https://matlao.example";

test("a readable address holds the words and the id, and only the id decides which page opens (M-175)", () => {
  const address = lookAddress({ id, title: "Stitch cornrows", place: { name: "Osu" } })!;
  assert.match(address, /^\/looks\/stitch-cornrows-osu-[0-9a-z]{25}\/$/);
  assert.equal(idFromAddress(address.split("/")[2]), id);
  assert.equal(idFromAddress("any-other-words-" + idToCode(id)), id);
  assert.equal(idFromAddress(idToCode(id)!.toUpperCase()), id);
  for (const edge of ["00000000-0000-0000-0000-000000000000", "ffffffff-ffff-ffff-ffff-ffffffffffff"]) assert.equal(idFromAddress(idToCode(edge)!), edge);
  for (const wrong of ["", "braids", "z".repeat(25), "x" + idToCode(id), id, "../" + "a".repeat(22)]) assert.equal(idFromAddress(wrong), null, wrong);
  assert.equal(idToCode("not-an-id"), null);
  assert.equal(lookAddress({ id: "x", title: "Braids" }), null);
});

test("address words: accents, hashtags, other alphabets and long titles", () => {
  assert.equal(addressWords("Adɛ's Côte d’Ivoire  LOOK!"), "ad-s-cote-divoire-look");
  assert.ok(addressWords("word ".repeat(40)).length <= 60);
  assert.equal(addressWords("a".repeat(90)).length, 60);
  assert.equal(addressWords("髪型"), "");
  assert.equal(personAddress({ id, displayName: "髪型" }), `/people/${idToCode(id)}/`);
  assert.equal(lookAddress({ id, caption: "Fresh fade #osu #barber\nSecond line stays out" }), `/looks/fresh-fade-${idToCode(id)}/`);
});

test("counts and error reports keep the kind of page, never the title or name in its address", () => {
  const look = "https://matlao.com" + lookAddress({ id, title: "Ama's wedding look" }), person = "https://matlao.com" + personAddress({ id, displayName: "Ama Mensah" });
  assert.equal((beforeSend("event", { url: look }) as { url: string }).url, "https://matlao.com/post/");
  assert.equal((beforeSend("event", { url: person }) as { url: string }).url, "https://matlao.com/profile/");
  assert.equal(new URLSearchParams(sourceFromUrl(new URL(person + "?utm_source=wa"))!).get("lp"), "/profile/");
  assert.equal(pageOfPath("/people/"), "/people/");
  assert.match(read("src/features/analytics/error-reports.ts"), /page: pageOfPath\(location\.pathname\)/);
});

test("only a public, published post gets its words into the address", () => {
  const post = { id, title: "Secret", status: "published" };
  assert.match(postPath(post), /^\/looks\/secret-/);
  for (const [hidden, key] of [[{ ...post, visibility: "link" }], [{ ...post, visibility: "private" }], [{ ...post, status: "processing" }], [post, "k".repeat(40)]] as const) {
    assert.ok(postPath(hidden, key).startsWith("/post/?id=" + id));
    assert.doesNotMatch(postPath(hidden, key), /secret/i);
  }
  assert.equal(postPath(id), "/post/?id=" + id);
  assert.match(profilePath({ id, displayName: "Ama" }), /^\/people\/ama-/);
  assert.match(postPhotoPath(post, 2), /\/\?photo=3$/);
  assert.match(postPhotoPath(post, 2, "k".repeat(40)), /&key=k+&photo=3$/);
});

test("the server asks for exactly the addresses the pages ask for, so nothing is read twice", () => {
  assert.equal(feedRequest({ mode: "discover", domainId: "hair" }), FIRST_FEED_PATH);
  assert.equal(peoplePath({ q: "", style: "", kind: "", area: "" }), "/api/people");
  assert.equal(explorePath(exploreChoice(new URLSearchParams("style=BRAIDS&area=Osu&q=x y"))), "/api/search?q=x+y&area=Osu&domain=hair&style=Braids");
  assert.equal(explorePath(exploreChoice(new URLSearchParams())), "/api/search?domain=hair");
  // The price and home visits of M-173 are read once too, for the server's page and the browser's.
  assert.equal(explorePath(exploreChoice(new URLSearchParams("q=braids&maxPrice=9000000&home=1"))), "/api/search?q=braids&domain=hair&maxPrice=1000000&home=1");
  assert.equal(explorePath(exploreChoice(new URLSearchParams("maxPrice=12.5&home=yes"))), "/api/search?domain=hair");
});

test("server reads carry no cookie, and anyone with a sign-in gets no content in the page", async () => {
  const source = read("src/features/connected/public-reads.ts");
  assert.match(source, /if \(await signedIn\(\)\) return \[\];/);
  assert.match(source, /VISITOR_HEADERS = \["cf-connecting-ip", "cf-ipcountry", "user-agent"\]/);
  let sent: RequestInit | undefined;
  const fetcher = async (_url: string, init: RequestInit) => { sent = init; return new Response(JSON.stringify({ text: "x".repeat(500) })); };
  assert.ok(await readPublic("/api/people", { apiOrigin: "http://api:3001", fetcher, headers: { "user-agent": "a" }, limit: 1000 }));
  assert.equal(sent?.credentials, "omit");
  assert.equal(new Headers(sent?.headers).get("cookie"), null);
  assert.equal(await readPublic("/api/people", { apiOrigin: "http://api:3001", fetcher, limit: 100 }), null, "too large to send inside a page");
  const { SESSION_COOKIES } = { SESSION_COOKIES: [...source.matchAll(/"((?:__Host-)?matlao_session)"/g)].map(match => match[1]) };
  const config = read("next.config.ts");
  for (const name of SESSION_COOKIES) assert.ok(config.includes(`key: "${name}"`), name + " keeps a member on the ready-made page");
  assert.equal(SESSION_COOKIES.length, 2);
  for (const page of ["home", "explore", "shop", "people", "collections"]) {
    assert.ok(existsSync(new URL(`../src/app/guest/${page}/page.tsx`, import.meta.url)));
    assert.ok(config.includes(`"${page}"]`));
    // A Suspense boundary could send the content hidden, waiting for a script to show it.
    assert.doesNotMatch(read(`src/app/guest/${page}/page.tsx`), /Suspense/);
  }
});

test("page facts state only what is known, and member text cannot leave the script element", () => {
  const post: any = { id, title: null, caption: "Fade </script><script>alert(1)</script>\nmore", hashtags: [], publishedAt: "2026-12-19T10:15:50Z", likeCount: 0, author: { id: authorId, displayName: "Ama" },
    place: { id: "p", name: "Osu", countryCode: "GH", parentName: null }, media: [{ kind: "image", status: "ready", url: "/api/media/x/content", madeWithAi: true }, { kind: "image", status: "processing", url: "/no" }] };
  const facts = postFacts(post, origin, "personal") as any;
  assert.equal(facts["@type"], "SocialMediaPosting");
  assert.equal(facts.author["@type"], "Person");
  assert.equal(facts.image.length, 1);
  assert.match(facts.image[0].digitalSourceType, /TrainedAlgorithmicMedia/);
  assert.ok(!("articleBody" in facts) && !("keywords" in facts));
  assert.ok(!("@type" in (postFacts(post, origin) as any).author), "an unknown kind is not guessed");
  const text = factsJson(facts);
  assert.ok(!text.includes("<"));
  assert.deepEqual(JSON.parse(text), JSON.parse(JSON.stringify(facts)));

  const profile: any = { account: { id: authorId, kind: "ORGANIZATION", displayName: "Osu Salon", handle: "osu" }, bio: [{ text: "We braid." }], followerCount: 3, location: "Osu" };
  const service: any = { kind: "service", name: "Box braids", description: "", price: { minor: 15000, currency: "GHS" }, place: { name: "Osu" }, serviceAreas: [{ name: "Labone" }] };
  const page = profileFacts(profile, [service, { ...service, price: null }], origin) as any;
  assert.equal(page.mainEntity["@type"], "Organization");
  assert.equal(page.mainEntity.makesOffer[0].priceSpecification.minPrice, "150.00");
  assert.ok(!("priceSpecification" in page.mainEntity.makesOffer[1]));
  assert.ok(!JSON.stringify(page).includes('"address"'), "where a member posts from is not where they live");

  const product = { id: "a", title: "Wig", price: 120, currency: "GHS", stock: 0, image: null };
  assert.match((productFacts(product, origin, "/x") as any).offers.availability, /OutOfStock/);
  assert.equal(productFacts({ ...product, sample: true }, origin, "/x"), null);
  assert.equal(productFacts({ ...product, canBuy: false }, origin, "/x"), null);
  assert.ok(!JSON.stringify(productFacts(product, origin, "/x")).includes("Rating"));
});

test("the feed, Explore and a post do not bring the whole shop or Studio", () => {
  for (const file of ["Feed.tsx", "FeedRail.tsx", "ShopRails.tsx", "ExploreGrid.tsx", "Post.tsx", "Offerings.tsx", "ProfilePortfolio.tsx"]) assert.doesNotMatch(read("src/features/connected/" + file), /^import [^;]*from "\.\/(?:Shop|Studio)";/m, file);
});

test("the first photo is not kept waiting: a phone takes the small file, and what is far down or for others only loads later (M-180)", () => {
  const media = read("src/features/connected/PostMedia.tsx");
  assert.match(read("src/features/connected/media-selection.ts"), /POST_PHOTO_SIZES = "\(max-width: 480px\) 180px, /);
  assert.match(media, /sizes = POST_PHOTO_SIZES/);
  assert.match(media, /const responsive = !saver && !fullQuality && small;/, "Load full quality gives the full file on a phone too");
  assert.match(media, /preload=\{saver \|\| !near \? "none" : "metadata"\}/);
  assert.match(read("src/features/connected/ExploreGrid.tsx"), /fetchPriority=\{first \? "high" : undefined\}/);
  const post = read("src/features/connected/Post.tsx");
  assert.match(post, /<WhenNear><PostShopSuggestions post=\{post\} \/><\/WhenNear>/);
  assert.doesNotMatch(post, /^import .*"\.\/(?:ShopRails|CollectionPrivacy)";/m);
  for (const file of ["Discussion.tsx", "Offerings.tsx", "Reviews.tsx", "ProfilePortfolio.tsx"]) assert.doesNotMatch(read("src/features/connected/" + file), /^import .*"\.\/(?:Moderation|OwnOfferings|BookingSchedule)";/m, file);
  // A part that fails to load must not take the page with it, as next/dynamic does.
  for (const file of ["Post.tsx", "Offerings.tsx", "OwnOfferings.tsx", "StaffModeration.tsx"]) assert.doesNotMatch(read("src/features/connected/" + file), /next\/dynamic/, file);
  assert.match(read("src/features/connected/lazy-part.tsx"), /setState\("missed"\); reportCaughtError\(error\)/);
  assert.match(read("src/features/connected/StaffModeration.tsx"), /capabilities\.editorialReview === true \? <Panel/);
});

test("an answer that came inside the page gives way: a removed post is gone after Back, and a member asks for their own", () => {
  for (const status of [401, 403, 404, 410]) assert.equal(keepsAfterFailure(true, status), false, String(status));
  for (const status of [undefined, 429, 500, 503]) assert.equal(keepsAfterFailure(true, status), true, "a failing connection or server keeps what is on screen");
  assert.equal(keepsAfterFailure(false, 404), true, "as before for an answer the browser asked for (M-076)");
  assert.equal(mustAskAgain("authenticated", { error: "", cameWithPage: true }), true);
  assert.equal(mustAskAgain("guest", { error: "", cameWithPage: true }), false);
  assert.equal(mustAskAgain("loading", { error: "failed", cameWithPage: true }), false);
  assert.equal(mustAskAgain("authenticated", { error: "" }), false, "a browser read made while loading stays valid (M-111)");
  assert.equal(mustAskAgain("guest", { error: "failed" }), true);
});
