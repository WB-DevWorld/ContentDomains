import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = (name: string) => readFileSync(new URL("../src/features/connected/" + name, import.meta.url), "utf8");

test("a refresh keeps loaded pages and on-screen content, and Try again never submits a form (M-076)", () => {
  assert.match(source("Shell.tsx"), /<button type="button" className="ct-button ct-button-soft" onClick=\{retry\}>Try again<\/button>/);
  assert.match(source("resource.ts"), /previous\.key === key && previous\.data !== null\s*&& keepsAfterFailure\([^\n]*\)\s*\? \{ \.\.\.previous,/);
  assert.match(source("post-pages.tsx"), /paging\.key === key\s*\? \(paging\.base === first\.data \|\| paging\.extra\.length/);
  const discussion = source("Discussion.tsx");
  assert.match(discussion, /\[postId, linkKey\]\);/);
  assert.match(discussion, /Your comment is posted\./);
  assert.doesNotMatch(discussion, /\}, \[resource\.data\]\);/);
});

test("report dialogs are named, blocking from a report asks first, and saving privacy waits for its impact (M-076)", () => {
  // Reports and enquiries open in place like v10, not as popups (13 Dec 2026).
  assert.doesNotMatch(source("Discussion.tsx"), /<dialog/);
  assert.doesNotMatch(source("Offerings.tsx"), /<dialog/);
  assert.match(source("Discussion.tsx"), /aria-expanded=\{open\} aria-controls=\{fieldsId\}/);
  assert.match(source("Offerings.tsx"), />Enquire<\/button>/);
  assert.match(source("Safety.tsx"), /"Yes, block " \+ author\.displayName/);
  assert.match(source("CollectionPrivacy.tsx"), /if \(impactPath && !impact\.data\)/);
});

test("an iPhone voice memo and other browser type aliases upload under their standard type (M-076)", async () => {
  const { mediaType, fileKind } = await import("../src/features/connected/upload.ts");
  assert.equal(mediaType("audio/x-m4a"), "audio/mp4");
  assert.equal(mediaType("audio/mp3"), "audio/mpeg");
  assert.equal(mediaType("", "Voice memo.M4A"), "audio/mp4");
  assert.equal(mediaType("image/jpg"), "image/jpeg");
  assert.equal(fileKind({ type: "", name: "clip.mov" }), "video");
  assert.equal(fileKind({ type: "", name: "notes.txt" }), undefined);
});

test("Studio never lets a member choose more photos and clips than a post allows (M-076)", () => {
  const studio = source("Studio.tsx");
  assert.match(studio, /const mediaLimit = curated \? 20 : 4;/);
  assert.match(studio, /disabled=\{!mediaIds\.includes\(item\.id\) && mediaIds\.length >= mediaLimit\}/);
  assert.match(studio, /\{mediaIds\.length\} of \{mediaLimit\} chosen\./);
});

test("small text and tab counts keep the 12 px floor (M-076)", () => {
  const css = readFileSync(new URL("../src/features/connected/connected.css", import.meta.url), "utf8");
  assert.match(css, /:where\(\.ct-app\) small:not\(\[class\]\) \{\s*font-size: max\(var\(--text-xs\), 0\.833em\);/);
  assert.match(css, /\.ct-app \.ld-tabs button span,[\s\S]*?\.ct-app \.ma-note-initial \{\s*font-size: var\(--text-xs\);/);
});
