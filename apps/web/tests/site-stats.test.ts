import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loaderScript, websiteId } from "../src/features/analytics/site-stats.ts";

// M-125: Umami site analytics, same-origin, off unless the server has a website id.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const ID = "94db1cb1-74f4-4a40-ad6c-962362670409";

test("the loader is empty without a valid website id", () => {
  for (const bad of [undefined, "", "abc", ID + "x", "<script>"]) assert.equal(loaderScript(websiteId(bad)), "");
  assert.equal(websiteId(" " + ID.toUpperCase() + " "), ID);
});

test("the tracker loads from Matlao's own address, without search strings, hashes or DNT visitors", () => {
  const script = loaderScript(ID);
  assert.match(script, /s.src="\/stats\/script.js"/);
  assert.match(script, /hostUrl=location.origin\+"\/stats"/);
  assert.match(script, /excludeSearch="true"/);
  assert.match(script, /excludeHash="true"/);
  assert.match(script, /doNotTrack="true"/);
  assert.ok(script.includes(JSON.stringify(ID)));
});

test("only the tracker and its collection address are passed through to Umami", () => {
  const config = read("../next.config.ts");
  assert.match(config, /source: "\/stats\/script.js", destination: umamiOrigin.origin \+ "\/script.js"/);
  assert.match(config, /source: "\/stats\/api\/send", destination: umamiOrigin.origin \+ "\/api\/send"/);
  assert.doesNotMatch(config, /source: "\/stats\/:path\*", destination/);
  assert.match(read("../src/app/layout.tsx"), /<script src="\/stats-loader\/" defer \/>/);
});
