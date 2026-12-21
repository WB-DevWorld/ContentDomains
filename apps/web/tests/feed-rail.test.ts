import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const rail = readFileSync(new URL("../src/features/connected/FeedRail.tsx", import.meta.url), "utf8");
const feed = readFileSync(new URL("../src/features/connected/Feed.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/features/connected/connected.css", import.meta.url), "utf8");

test("the Feed column shows sponsored campaigns with their beacons, else Matlao's own offers (M-107)", () => {
  assert.match(feed, /<FeedRail \/>/);
  assert.match(rail, /\/api\/feed\/sponsored/);
  assert.match(rail, /useViewabilityBeacon/);
  assert.match(rail, /promotionEvent\("click"/);
  assert.match(rail, /<SponsoredLabel /); // M-132: the label opens a panel on who paid and the rules
  assert.match(rail, /From Matlao/);
  assert.match(rail, /min-width: 901px/, "phones never request or count these cards");
  assert.match(css, /\.sf-ads \{ position: sticky/);
  assert.match(css, /@media \(max-width: 900px\) \{ \.sf-ads \{ display: none; \} \}/);
});
