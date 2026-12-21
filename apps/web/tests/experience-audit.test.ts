// Experience audit fixes (M-136, docs/quality/EXPERIENCE-AUDIT.md).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("an empty, unfiltered feed welcomes instead of blaming filters (EA-031)", () => {
  const feed = read("features/connected/Feed.tsx");
  assert.match(feed, /narrowed=\{mode !== "discover" \|\| filterCount > 0 \|\| !!authorId\}/);
  assert.match(feed, /The first looks are on their way/);
  assert.match(feed, /narrowed \? <div className="sf-empty">[\s\S]*Try another filter/);
});

test("five phone destinations fit beside More on 360–390 px screens (EA-033)", () => {
  const css = read("features/connected/connected.css");
  assert.match(css, /\.ct-bottom-scroll \.mn-nav-item \{ flex: 0 0 max\(56px, 20%\)/);
});

test("Contact Matlao topics match the API's list (M-137)", async () => {
  const { readFile } = await import("node:fs/promises");
  const api = await readFile(new URL("../../api/src/contact/contact.ts", import.meta.url), "utf8");
  const web = await readFile(new URL("../src/features/connected/contact-topics.ts", import.meta.url), "utf8");
  const apiKeys = /CONTACT_TOPICS = \[([^\]]+)\]/.exec(api)![1].match(/'([a-z_]+)'/g)!.map(k => k.slice(1, -1));
  const webPairs = [...web.matchAll(/key: "([a-z_]+)", label: "([^"]+)"/g)].map(m => [m[1], m[2]]);
  assert.deepEqual(webPairs.map(p => p[0]), apiKeys);
  for (const [key, label] of webPairs) assert.ok(api.includes(`${key}: '${label}'`), `label for ${key} matches`);
});
