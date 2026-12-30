import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { offeringTerms, PRICE_UNCLEAR } from "../src/features/connected/offering-terms.ts";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("owners edit an offering's details and photos; kind and place stay as created", () => {
  const offerings = read("features/connected/OwnOfferings.tsx");
  assert.match(offerings, /method: "PATCH"/);
  assert.match(offerings, /version: existing\.version/);
  assert.match(offerings, /\{!existing && <><h2 className="ct-small-heading">/);
  assert.ok(offerings.includes("Edit details and photos"));
});

test("either side can close an enquiry, which then takes no replies", () => {
  const activity = read("features/connected/Activity.tsx");
  assert.match(activity, /"\/close", \{ method: "POST"/);
  assert.match(activity, /\["closed", "reported"\]\.includes\(enquiry\.status\) \? <p className="ct-info">/);
});

test("one People page at /people/: Explore, Collections, Account, your own profile, the feed and menus lead there (EA-017)", () => {
  for (const file of ["ExploreGrid.tsx", "Destinations.tsx", "Account.tsx", "ProfilePortfolio.tsx", "Feed.tsx", "menu-groups.ts"]) assert.match(read("features/connected/" + file), /href[=:] ?"\/people\/"/, file);
  // The three old pages are gone, and nothing links to them.
  for (const old of ["community", "makers", "discover-people"]) assert.equal(existsSync(new URL("../src/app/" + old + "/page.tsx", import.meta.url)), false, old);
  for (const file of ["ExploreGrid.tsx", "Destinations.tsx", "Account.tsx", "ProfilePortfolio.tsx", "Feed.tsx", "Shell.tsx", "People.tsx"]) assert.doesNotMatch(read("features/connected/" + file), /"\/(community|makers|discover-people)\//, file);
  const people = read("features/connected/People.tsx");
  assert.match(people, /export function ConnectedPeople\(/);
  // Sponsored people only on the unfiltered list (M-132).
  assert.match(people, /const sponsored = filtered \? \[\] :/);
});

test("offering price and time read like v10's Services card, and profiles show a member's offerings (M-081)", async () => {
  const offerings = read("features/connected/Offerings.tsx");
  const profile = read("features/connected/ProfilePortfolio.tsx");
  assert.match(profile, /profileOfferingsPath\(accountId\)/);
  assert.match(profile, /<ProfileOfferings accountId=\{profile\.account\.id\}/);
  assert.match(profile, /href="\/people\/">[^]*?People<\//);
  assert.match(profile, /href="\/listings\/">[^]*Your products and services/);
  assert.match(offerings, /<dt>From<\/dt>/);
  assert.match(offerings, /<dt>Approx\. time<\/dt>/);
});

test("Explore search bar, Filters button and header links follow v10", () => {
  const explore = read("features/connected/ExploreGrid.tsx");
  const css = read("features/connected/v10-explore.css");
  assert.ok(explore.includes('aria-label="Search posts"><Icon name="search" size={20} /></button>'));
  assert.ok(explore.includes('aria-label="Clear search"'));
  assert.ok(explore.includes('<Icon name="x" size={18} />'));
  assert.ok(explore.includes('<Icon name="filter" size={18} /> Filters'));
  assert.ok(explore.includes('<span className="ct-ex-short-domain">Fields</span>'));
  assert.match(css, /\.ct-ex-toolbar form button \{[^}]*width: 42px;[^}]*border-radius: 50%;/);
  assert.match(css, /\.ct-ex-toolbar \.ct-ex-filter span \{[^}]*background: #634959;/);
  const narrow = css.slice(css.indexOf("@container ct-explore (max-width: 610px)"));
  assert.ok(narrow.includes(".ct-ex-short-domain { display: inline; }"));
});

test("post page title is smaller with more letter spacing, as the owner asked", () => {
  const css = read("features/connected/connected.css");
  assert.ok(css.includes(".ld-post .ld-title { font-size: clamp(1rem, 1.25vw, 1.12rem); font-weight: 720; letter-spacing: -0.01em;"));
});

test("header shows Feed, Explore, Shop and Rankings; phones get a scrolling bar with a fixed More; Saved and Rankings stay reachable", () => {
  const shell = read("features/connected/Shell.tsx");
  const extras = shell.slice(shell.indexOf("const extraDestinations"));
  assert.ok(extras.indexOf('href: "/rankings/"') < extras.indexOf('href: "/saved/"'));
  assert.ok(extras.indexOf('href: "/saved/"') < extras.indexOf('href: "/people/"'));
  assert.ok(shell.includes("const desktopItems = withShop([destinations[0], destinations[1], extraDestinations[3], extraDestinations[0]]);"));
  assert.ok(extras.indexOf('href: "/shop/"') > 0);
  assert.ok(read("features/connected/menu-groups.ts").includes('{ href: "/saved/", label: "Saved posts", icon: "saved" }'));
  assert.ok(shell.includes('className="ct-bottom-scroll"'));
  assert.ok(shell.includes('className={"mn-nav-item ct-bottom-more"'));
  assert.ok(read("features/connected/connected.css").includes(".ct-bottom-more {\n    position: relative; z-index: 2;"));
  const feed = read("features/connected/Feed.tsx");
  assert.ok(!feed.includes("openHref"));
  assert.ok(feed.includes("if (openFromCard(event.target, event.currentTarget)) router.push(postPhotoPath(post, photo));"));
  assert.ok(feed.includes(".sf-media, .sf-movie"));
  assert.ok(feed.includes("Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10"));
  assert.ok(!feed.includes("touch-action"));
  assert.ok(feed.includes('<Link className="ct-caption-open" href={postPhotoPath(post, photo)}>{post.title ? post.title + (post.caption ? " · " + post.caption : "") : post.caption}</Link>'));
  assert.ok(read("features/connected/ProfilePortfolio.tsx").includes('<Link href="/rankings/"><Icon name="rankings" size={19} /> Rankings</Link>'));
  assert.ok(read("features/connected/People.tsx").includes('href="/rankings/">Rankings</Link>'));
});

test("staging click-through fixes: blocked profile, ••• after report, photo counter, badge wrap", () => {
  const profile = read("features/connected/ProfilePortfolio.tsx");
  assert.ok(profile.includes("if (blockedNow) return <BlockedProfile"));
  assert.ok(profile.includes('"Unblock " + name'));
  const safety = read("features/connected/Safety.tsx");
  assert.ok(!safety.includes('if (receipt) return <span className="ac-receipt"'));
  assert.ok(safety.includes("You reported this post"));
  const media = read("features/connected/PostMedia.tsx");
  assert.ok(media.includes('<span aria-hidden="true">{index + 1} / {items.length}</span>'));
  assert.ok(media.includes('" of " + items.length'));
  assert.ok(read("features/connected/connected.css").includes(".ct-portfolio-top .ct-curated-badge { white-space: normal; max-width: 100%; border-radius: 10px; }"));
});

test("profile actions and staff comment moderation live in ••• menus", () => {
  const profile = read("features/connected/ProfilePortfolio.tsx");
  assert.ok(profile.includes('aria-label={"More for " + name}'));
  assert.ok(profile.includes('<BlockAccount startOpen accountId={id}'));
  assert.ok(profile.includes('<ModerationPanel startOpen kind="profile"'));
  const discussion = read("features/connected/Discussion.tsx");
  assert.ok(discussion.includes('<ModerationPanel compact kind="comment"'));
  assert.ok(read("features/connected/Moderation.tsx").includes('"Moderate this " + kind'));
});

test("Explore video tiles show the server's first-frame still, or the clip's own first frame unless Data Saver is on", () => {
  const explore = read("features/connected/ExploreGrid.tsx");
  assert.ok(explore.includes('<img className="ct-ex-poster" src={poster}'));
  assert.ok(explore.includes('<video className="ct-ex-poster" src={videoSource + "#t=0.1"} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} />'));
  assert.ok(explore.includes("readyVideo && !poster && !lowData"));
  assert.ok(read("features/connected/PostMedia.tsx").includes("poster={near ? safeMediaUrl(item.posterUrl) || undefined : undefined}"));
});

test("the phone Featured row stays one scrolling row, after the v10 port in the cascade", () => {
  const featured = read("features/connected/v10-featured.css");
  const phone = featured.indexOf("@media (max-width: 640px)");
  assert.ok(phone > featured.indexOf("flex-wrap: wrap"), "the phone rule must come after the port's wrap rule");
  assert.ok(featured.slice(phone).includes(".mb-placement .mb-circles { flex-wrap: nowrap; overflow-x: auto;"));
  assert.ok(!read("features/connected/connected.css").includes(".mb-circles { flex-wrap: nowrap"));
});

test("on phones the own profile's invite box takes the full row, so /me/ never scrolls sideways", () => {
  const profile = read("features/connected/v10-profile.css");
  assert.ok(profile.includes(".ct-portfolio-head .ct-invite-nudge { grid-column: 1 / -1;"));
});

test("a price typed with a comma or a space is read right or refused, never a hundred times too high (M-188)", () => {
  const minor = (price: string) => { const terms = offeringTerms(price, "", ""); return typeof terms === "string" ? terms : terms.priceMinor; };
  for (const [typed, expected] of [["320", 32000], ["45.50", 4550], ["45.", 4500], ["1,250", 125000], ["1,250.50", 125050], ["1 250", 125000], ["12 500.50", 1250050], [" 320 ", 32000], ["GHS 1,250", 125000], ["GH₵320", 32000], ["GH¢ 12.50", 1250], ["", null], ["1,000,000", 100000000]] as const) assert.equal(minor(typed), expected, typed);
  for (const typed of ["12,50", "1,5", "12 50", "1 5", "GHS 12 50", "1 250,50", "12,500,5", "1.250,00", "1,25", "abc", "-5", "12.505"]) assert.equal(minor(typed), PRICE_UNCLEAR, typed);
  assert.equal(minor("1,000,001"), "Enter a price up to GHS 1,000,000.");
  assert.deepEqual(offeringTerms("12.50", "1", "30"), { priceMinor: 1250, priceCurrency: "GHS", durationMinutes: 90 });
});

test("no form takes commas out of an amount by itself (M-188)", () => {
  for (const file of ["offering-terms.ts", "OwnOfferings.tsx", "AdminPromotions.tsx", "AdminAds.tsx", "Wallet.tsx", "promote-shared.tsx", "SponsorSpots.tsx", "AdminWallet.tsx"]) {
    // Preparing a stored amount for a field ("1,000.00" to "1000.00") is fine: the server wrote it.
    const source = read("features/connected/" + file).replace('formatMinor("", s.maximumBudgetMinor).trim().replace(/,/g, "")', "");
    assert.doesNotMatch(source, /replace(All)?\((\/\[?,|",")/, file);
  }
});
