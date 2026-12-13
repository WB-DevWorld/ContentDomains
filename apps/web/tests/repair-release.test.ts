import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { profileSignInReturn, routeReturnTo, safeReturnTo, signupPath } from "../src/features/connected/mode.ts";
import { filterDomains, normalizeDomainShortlist } from "../src/features/connected/domain-registry.ts";
import { nextDomainShortlist } from "../src/features/connected/domain-shortlist.ts";
import { draftAbsenceChoice, draftLoadChoice, draftSaveAcknowledged } from "../src/features/connected/draft-state.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("the shared feed card restores the in-flow media frame", () => {
  const feed = read("../src/features/connected/Feed.tsx");
  const carousel = read("../src/features/connected/PostMedia.tsx");
  const css = read("../src/features/connected/v10-post-media.css");
  // The feed card and the post page share v10's carousel and full-photo viewer.
  assert.match(feed, /<MediaCarousel /);
  assert.match(carousel, /className="sf-media-panels" data-frame=\{index\}/);
  assert.match(carousel, /className="sf-photo-main"/);
  assert.match(carousel, /className="sf-lightbox"/);
  assert.match(css, /\.sf-media-panels \{[\s\S]*aspect-ratio: 4\/4\.55/);
  assert.match(css, /\.sf-photo-main \{[\s\S]*position: absolute/);
  assert.doesNotMatch(feed, /min-height:\s*\d+px/);
});

test("sign-in links follow the current route and profile has its own fallback", () => {
  assert.equal(routeReturnTo("/activity/", "", "#updates"), "/activity/#updates");
  assert.equal(routeReturnTo("/studio/", "draft=1", ""), "/studio/?draft=1");
  assert.equal(routeReturnTo("/library/", "?kept=1", "#files"), "/library/?kept=1#files");
  assert.equal(safeReturnTo("/api/auth/login"), "/");
  assert.equal(safeReturnTo("/account/"), "/");
  assert.equal(profileSignInReturn(null, false), "/me/");
  assert.equal(profileSignInReturn("/saved/?tab=posts#kept", true), "/saved/?tab=posts#kept");
  assert.equal(profileSignInReturn("/api/auth/callback", true), "/");
  assert.equal(profileSignInReturn("https://evil.example/", true), "/");
  assert.match(signupPath("/me/"), /returnTo=%2Fme%2F/);
  const prompt = read("../src/features/connected/session.tsx");
  const account = read("../src/features/connected/Account.tsx");
  const route = read("../src/features/connected/route-return.tsx");
  const saved = read("../src/features/connected/Saved.tsx");
  assert.match(route, /usePathname\(\)/);
  assert.match(route, /useSearchParams\(\)/);
  assert.match(route, /location\.hash/);
  assert.match(prompt, /useRouteReturn\(\)/);
  assert.match(saved, /useRouteReturn\("\/saved\/"\)/);
  assert.doesNotMatch(prompt, /location\.pathname \+ location\.search/);
  assert.match(account, /profileSignInReturn/);
});

test("domain shortlist ignores malformed storage and keeps titles separate from actions", () => {
  for (const raw of ["null", "{\"hair\":true}", "\"hair\"", "not-json", ""]) assert.deepEqual(normalizeDomainShortlist(raw), []);
  assert.deepEqual(normalizeDomainShortlist("[\"hair\",\"nope\",\"hair\"]"), ["hair"]);
  assert.deepEqual(JSON.parse(nextDomainShortlist("[]", "nails")), ["nails"]);
  assert.deepEqual(JSON.parse(nextDomainShortlist("[\"nails\"]", "nails")), []);
  assert.equal(filterDomains("kente", "All fields").some(domain => domain.id === "tailoring"), true);
  assert.equal(filterDomains("", "Technology").every(domain => domain.family === "Technology"), true);
  const browser = read("../src/features/connected/DomainBrowser.tsx");
  const links = read("../src/features/connected/connected.css");
  assert.match(browser, /<h3>\{domain\.name\}<\/h3>/);
  assert.match(browser, /Not open for publishing yet/);
  assert.match(browser, /className="md-primary"/);
  assert.doesNotMatch(browser, /ct-profile-links/);
  assert.match(links, /\.ct-profile-links > a \{/);
  assert.doesNotMatch(links, /\.ct-profile-links a \{/);
});

test("data saver uses real small renditions and style controls do not claim a capability that is absent", () => {
  const feed = read("../src/features/connected/Feed.tsx");
  const shell = read("../src/features/connected/Shell.tsx");
  const frame = read("../src/features/connected/PostMedia.tsx");
  // Data Saver now has server-provided 720-pixel renditions; it only promises them where one is ready.
  assert.match(feed, /setDataSaver\(event\.target\.checked\)/);
  assert.match(shell, /role="switch" aria-checked=\{dataSaver\}/);
  assert.match(shell, /smaller size where one is ready/);
  assert.match(frame, /saver && small \? small : source/);
  assert.doesNotMatch(frame, /-sm\.webp/, "never derive a private rendition path in the browser");
  assert.match(feed, /Style classification is not available yet/);
  assert.match(feed, /disabled=\{name !== allStyles\}/);
});

test("style chips and the Style select stay hidden while no style classification exists", () => {
  const domains = read("../src/features/connected/domains.ts");
  const feed = read("../src/features/connected/Feed.tsx");
  const explore = read("../src/features/connected/ExploreGrid.tsx");
  assert.match(domains, /export const styleClassificationAvailable: boolean = false;/);
  // Every rendering of the style choices sits behind the switch; the hashtag chips do not.
  assert.match(feed, /\{styleClassificationAvailable && topicStyles\.map\(/);
  assert.match(feed, /\{styleClassificationAvailable && <>\s*<label>Style<select/);
  assert.match(feed, /\{topicTags\.map\(name => <button/);
  assert.match(explore, /\{styleClassificationAvailable && <>\s*<div className="ct-ex-styles"/);
  for (const source of [feed, explore]) {
    const unguarded = source.split("\n").filter(line => /topicStyles\.map/.test(line) && !/styleClassificationAvailable/.test(line));
    // The only unguarded uses are inside a guarded fragment, which the checks above pin.
    assert.ok(unguarded.every(line => /<option key=\{name\}>|aria-pressed=\{name === allStyles && !style\}/.test(line)), unguarded.join("\n"));
  }
});

test("Promote is a real page now (M-058): no rewrite to the unavailable page", () => {
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.doesNotMatch(config, /\["promote"\]/);
  assert.match(readFileSync(new URL("../src/app/promote/page.tsx", import.meta.url), "utf8"), /Promote/);
});

test("a draft load keeps newer typing and acknowledges only the saved revision", () => {
  const empty = JSON.stringify({ caption: "" });
  const saved = JSON.stringify({ caption: "typed" });
  assert.equal(draftLoadChoice(empty, empty, true), "apply-server");
  assert.equal(draftLoadChoice(saved, empty, true), "review-conflict");
  assert.equal(draftLoadChoice(saved, empty, true, saved), "apply-server");
  assert.equal(draftLoadChoice(saved, empty, true, JSON.stringify({ caption: "other tab" })), "review-conflict");
  assert.equal(draftLoadChoice(saved, empty, false), "keep-local");
  assert.equal(draftAbsenceChoice(saved, empty, true), "review-discarded");
  assert.equal(draftAbsenceChoice(saved, empty, false), "keep-local");
  assert.equal(draftAbsenceChoice(empty, empty, true), "keep-local");
  assert.equal(draftSaveAcknowledged("a", "a"), true);
  assert.equal(draftSaveAcknowledged("a", "b"), false);
  const studio = read("../src/features/connected/Studio.tsx");
  assert.match(studio, /draftContentMark\(result\.draft\)/);
  assert.match(studio, /draftAbsenceChoice\(markRef\.current, emptyDraftMark, Boolean\(generationRef\.current\)\)/);
  assert.match(studio, /expectedGeneration/);
  assert.match(studio, /Try opening again/);
  assert.match(studio, /setVisibility\(next\.narrationVisibility\)/);
  assert.match(studio, /will not be changed to public/);
});
