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
  assert.match(css, /\.ct-bottom-scroll \.mn-nav-item \{ flex: 0 0 max\(56px, calc\(\(100% - 10px\) \/ 5\)\)/);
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

test("a visitor's Save waits through sign-in and is asked about, never replayed silently (EA-043, Chameleon ACT-09)", async () => {
  const store = new Map<string, string>();
  (globalThis as any).sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
  const { rememberPending, readPending, clearPending, PENDING_MS } = await import("../src/features/connected/pending-store.ts");
  const id = "0f0e8a2c-1111-4222-8333-444455556666";
  rememberPending({ kind: "save", id, label: "The low taper" }, "/explore/?q=taper", 1000);
  assert.deepEqual(readPending(2000), { kind: "save", id, label: "The low taper", path: "/explore/?q=taper", at: 1000 });
  assert.equal(readPending(1000 + PENDING_MS), null, "too old: dropped");
  assert.equal(store.size, 0, "and cleared");
  store.set("matlao:pending-action", JSON.stringify({ kind: "delete", id, label: "x", path: "/", at: 1 }));
  assert.equal(readPending(2), null, "unknown actions are refused");
  store.set("matlao:pending-action", JSON.stringify({ kind: "save", id, label: "x", path: "//evil.example", at: 1 }));
  assert.equal(readPending(2), null, "only Matlao paths");
  clearPending();
  const prompt = read("features/connected/pending-action.tsx");
  assert.match(prompt, /Save this post\?/);
  assert.match(prompt, /Not now/);
  assert.match(read("features/connected/Shell.tsx"), /<PendingActionPrompt \/>/);
  assert.match(read("features/connected/PostActions.tsx"), /signInFor\(\{ kind: "save", id: post\.id/);
});

test("a photo that fails to load says so and offers Try again (EA-044, Chameleon M05)", () => {
  const media = read("features/connected/PostMedia.tsx");
  assert.match(media, /onError=\{onFail\}/);
  assert.match(media, /This photo didn’t load/);
  assert.match(media, />Try again</);
});

test("Free members see only plans they can upgrade to; paid members also see Free (owner, 21 Dec)", () => {
  const membership = read("features/connected/Membership.tsx");
  assert.match(membership, /const choices = data \? data\.plans\.filter\(entry => entry\.plan !== "Free" \|\| data\.plan !== "Free"\) : \[\];/);
  const table = membership.slice(membership.indexOf('id="mb-compare-title"'));
  assert.doesNotMatch(table.slice(0, table.indexOf("</table>")), /data\.plans\.map\(/, "the comparison table uses the same filtered list");
});
