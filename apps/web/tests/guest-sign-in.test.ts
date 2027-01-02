// M-153: every way in for a visitor leads to the right page, and back to where they were.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { finishJoiningPath, headerReturn, keyQuery, postPath, safeReturnTo, signInPath, signupPath } from "../src/features/connected/mode.ts";
import { pendingLinkKey } from "../src/features/connected/pending-store.ts";
import { showsOffer } from "../src/features/connected/install-rules.ts";

const dir = new URL("../src/features/connected/", import.meta.url);
const source = (name: string) => readFileSync(new URL(name, dir), "utf8");

test("the header sends people back to the page they were on", () => {
  assert.equal(headerReturn("/shop/bag/"), "/shop/bag/");
  assert.equal(headerReturn("/post/?id=1#comments"), "/post/?id=1#comments");
});

test("pages about signing in are never where a sign-in ends", () => {
  for (const page of ["/join/", "/join/?code=ABCDEFGHJK", "/signin-problem/?reason=refused", "/auth-complete/"]) assert.equal(headerReturn(page), "/", page);
  assert.equal(headerReturn("/join/?next=%2Fshop%2Fbag%2F"), "/shop/bag/");
  assert.equal(headerReturn("/account/"), "/me/");
  assert.equal(headerReturn("/account/?next=%2Fstudio%2F"), "/studio/");
});

test("no address can send a sign-in to another site", () => {
  for (const page of ["//evil.example/", "/join/?next=https%3A%2F%2Fevil.example%2F", "/join/?next=%2F%2Fevil.example", "/account/?next=%2F%2Fevil.example"]) assert.equal(headerReturn(page), "/", page);
  for (const path of ["/..//evil.example", "/.//evil.example/x", "/%2e//evil.example"]) assert.equal(safeReturnTo(path), "/", path);
});

test("an invite code keeps the page the person came from", () => {
  assert.equal(signupPath("/shop/bag/", "abcde-fghjk"), "/api/auth/signup?returnTo=%2Fshop%2Fbag%2F&invite=ABCDEFGHJK");
  assert.equal(signInPath("/shop/bag/"), "/api/auth/login?returnTo=%2Fshop%2Fbag%2F");
  const join = source("Join.tsx");
  assert.match(join, /\(finishing \? finishJoiningPath : signupPath\)\(next, valid \?\? undefined, true\)/);
  assert.doesNotMatch(join, /sign(?:up|In)Path\("\/"/);
});

test("only the join page says that somebody is 18 or older, and only after they ticked it (M-238)", () => {
  assert.equal(signupPath("/plans/", undefined, true), "/api/auth/signup?returnTo=%2Fplans%2F&adult=1");
  assert.equal(finishJoiningPath("/plans/", "ABCDEFGHJK", true), "/api/auth/login?returnTo=%2Fplans%2F&invite=ABCDEFGHJK&adult=1");
  assert.match(source("Join.tsx"), /adultBox\.current\?\.checked === true[\s\S]*if \(!adult\) \{ adultBox\.current\?\.focus\(\); return; \}\s*location\.assign/);
  for (const name of readdirSync(dir).filter(file => /\.tsx?$/.test(file) && file !== "Join.tsx" && file !== "mode.ts")) {
    assert.doesNotMatch(source(name), /adult=1|finishJoiningPath|signupPath\([^()]*(?:\([^()]*\))?[^()]*, true\)/, name);
  }
});

test("every page that needs an account says what it is for, and staff pages offer sign-in only", () => {
  const prompts = source("guest-prompt.tsx");
  for (const page of ["activity", "bookings", "insights", "library", "listings", "offerings", "plans", "promote/results", "promote/several", "promote/sponsor", "shop/pay", "studio", "wallet"]) assert.ok(prompts.includes(`["/${page}", {`), page);
  for (const page of ["admin", "moderation", "review-queue", "curated-accounts", "settings/articles"]) assert.ok(prompts.includes(`["/${page}", STAFF]`), page);
  assert.match(source("session.tsx"), /create=\{!staff\}/);
  assert.doesNotMatch(prompts, /GHS|price/i);
});

test("Create an account always comes with the terms", () => {
  for (const name of readdirSync(dir).filter(file => file.endsWith(".tsx"))) {
    const text = source(name);
    if (/href=\{signupPath\(/.test(text)) assert.match(text, /<SignupConsent \/>/, name);
  }
});

test("commenting, enquiring and buying data offer Create an account, once per area and back to the same place", () => {
  assert.match(source("Discussion.tsx"), /Sign in to comment[\s\S]*<GuestCreate to=\{here\} \/>/);
  assert.match(source("Intelligence.tsx"), /<GuestCreate to="\/intelligence\/" \/>/);
  const offerings = source("Offerings.tsx");
  assert.equal(offerings.match(/<GuestCreate to=\{here\} \/>/g)?.length, 2);
  // The terms belong under the list, not on every card.
  const button = offerings.slice(offerings.indexOf("export function EnquiryButton"), offerings.indexOf("export function ProfileOfferings"));
  assert.doesNotMatch(button, /GuestCreate/);
});

test("a post shared by link only keeps its key through sign-in", () => {
  assert.equal(postPath("1"), "/post/?id=1");
  assert.equal(signInPath(postPath("1", "k/2") + "#comments"), "/api/auth/login?returnTo=%2Fpost%2F%3Fid%3D1%26key%3Dk%252F2%23comments");
  assert.match(source("Discussion.tsx"), /const here = postPath\(postId, linkKey\) \+ "#comments"/);
  assert.match(source("Offerings.tsx"), /const here = postPath\(post\.id, linkKey\) \+ "#services"/);
  assert.match(source("Safety.tsx"), /signInPath\(postPath\(postId, linkKey\)\)/);
  assert.match(source("Post.tsx"), /<PostSafety compact postId=\{post\.id\} linkKey=/);
});

test("the install card stays off the pages for joining and signing in", () => {
  const state = { now: 1, standalone: false, installedAt: null, hiddenUntil: null, online: true };
  for (const pathname of ["/join/", "/account/", "/signin-problem/", "/auth-complete/"]) assert.equal(showsOffer({ ...state, pathname }), false, pathname);
  assert.equal(showsOffer({ ...state, pathname: "/" }), true);
});

test("taking part in a post shared by link only sends its key", () => {
  assert.equal(keyQuery(), "");
  assert.equal(keyQuery("k/2"), "?key=k%2F2");
  assert.equal(pendingLinkKey({ id: "1", path: "/post/?id=1&key=abc#comments" }), "abc");
  assert.equal(pendingLinkKey({ id: "1", path: "/post/?id=2&key=abc" }), undefined);
  assert.equal(pendingLinkKey({ id: "1", path: "/" }), undefined);
  assert.match(source("Discussion.tsx"), /"\/comments" \+ keyQuery\(linkKey\)/);
  assert.match(source("PostActions.tsx"), /"\/like" \+ keyQuery\(linkKey\)/);
  assert.match(source("Safety.tsx"), /"\/reports" \+ keyQuery\(linkKey\)/);
});
