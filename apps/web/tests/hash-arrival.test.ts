import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ARRIVE_WITHIN_MS, SETTLED_MS, nextLook, partOf } from "../src/features/connected/hash-arrival.ts";

const read = (name: string) => readFileSync(new URL("../src/features/connected/" + name, import.meta.url), "utf8");

test("a link to a part waits for the part, follows it while the page loads and then lets go", () => {
  assert.equal(nextLook({ waited: 100, still: 100, top: null, before: null }), "wait", "not drawn yet");
  assert.equal(nextLook({ waited: 200, still: 200, top: 900, before: null }), "move");
  assert.equal(nextLook({ waited: 300, still: 100, top: 80, before: 80 }), "stay");
  assert.equal(nextLook({ waited: 900, still: 700, top: 420, before: 80 }), "move", "a list above it has loaded");
  assert.equal(nextLook({ waited: 900, still: 700, top: 420, before: 80, scrolled: true }), "stop", "the person, or their screen reader, scrolled");
  assert.equal(nextLook({ waited: 5000, still: SETTLED_MS, top: 80, before: 80 }), "stop");
  assert.equal(nextLook({ waited: ARRIVE_WITHIN_MS, still: 0, top: null, before: null }), "stop", "a part that never comes");
});

test("the skip link and plain links are left to the browser", () => {
  assert.equal(partOf("#invite"), "invite");
  assert.equal(partOf("#content"), "");
  assert.equal(partOf("#comments"), "", "a post brings its tabs into view itself");
  assert.equal(partOf("#"), "");
  assert.equal(partOf("#a%20b"), "a b");
  assert.equal(partOf("#100%"), "100%");
});

test("the invite section is drawn before its data, and says when it could not be read", () => {
  const source = read("InviteFriends.tsx");
  const panel = source.slice(source.indexOf("export function InvitePanel"), source.indexOf("export function InviteNudge"));
  assert.ok(panel.indexOf('id="invite"') < panel.indexOf("const next = nextInvite"), "the section stands before the data is needed");
  assert.match(panel, /<Problem message=\{invites\.issue\} retry=\{invites\.retry\}/);
});

test("the search field draws one ring", () => {
  const css = read("v10-shell.css");
  assert.match(css, /\.mn-search:has\(input:focus-visible\)[^}]*outline: 2px/);
  assert.match(css, /\.mn-search input:focus-visible \{\s*outline: none/);
});
