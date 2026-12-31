import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = (name: string) => readFileSync(new URL("../src/features/connected/" + name, import.meta.url), "utf8");

test("panels that open in place give focus back to their button when they close (M-084)", () => {
  assert.match(source("focus-return.ts"), /setOpen\(false\);\s*requestAnimationFrame\(\(\) => trigger\.current\?\.focus\(\)\);/);
  for (const name of ["Safety.tsx", "Discussion.tsx", "Feed.tsx", "Activity.tsx", "Reviews.tsx"]) {
    const file = source(name);
    assert.match(file, /const \{ trigger, close \} = useFocusReturn\(setOpen\);/, name);
    assert.match(file, /ref=\{trigger\}/, name);
    assert.doesNotMatch(file, /onClick=\{\(\) => setOpen\(false\)\}>Cancel/, name);
  }
  const offerings = source("Offerings.tsx");
  assert.match(offerings, /useFocusReturn\(setOpen\)/);
  assert.match(offerings, /onClick=\{closeEnquiry\}>Cancel/);
  assert.match(source("Safety.tsx"), /ref=\{receiptLine\} tabIndex=\{-1\}/);
});

test("a decided review item says what happened and takes focus to that line (M-084)", () => {
  const queue = source("ReviewQueue.tsx");
  assert.match(queue, /role="status" ref=\{receiptLine\} tabIndex=\{-1\}/);
  assert.equal((queue.match(/onChanged=\{\(\) => decided\(/g) ?? []).length, 3);
});

test("a long description is cut to four lines, and its one button opens and closes it without losing the keyboard", () => {
  const long = source("LongText.tsx");
  assert.match(source("offer.css"), /\.is-short \{[^}]*-webkit-line-clamp: 4/);
  assert.match(long, /ct-preserve-text/, "line breaks are kept");
  assert.match(long, /\(long \|\| open\) && <button type="button"[^>]*aria-expanded=\{open\} aria-controls=\{id\}/);
  assert.equal((long.match(/<button/g) ?? []).length, 1);
  assert.match(source("Offerings.tsx"), /<LongText className="ct-offer-said"/);
  assert.match(source("OwnOfferings.tsx"), /<LongText text=\{offering\.description\}/);
});

test("the profile's ••• menu closes on a press beside it, on Escape and when the focus leaves", () => {
  const file = source("ProfilePortfolio.tsx");
  const menu = file.slice(file.indexOf("function ProfileMenu("), file.indexOf("function ProfileAction("));
  assert.match(menu, /addEventListener\("pointerdown", away\)/);
  assert.match(menu, /event\.key === "Escape"\) \{ setMenu\(false\); button\.current\?\.focus\(\); \}/);
  assert.doesNotMatch(menu.slice(menu.indexOf("const away"), menu.indexOf("const key")), /focus\(/, "an outside press keeps the focus where it lands");
  assert.match(menu, /onBlur=\{event => \{ if \(event\.relatedTarget && !event\.currentTarget\.contains\(event\.relatedTarget\)\) setMenu\(false\)/);
});

test("the arrow and the words of a back link share one underline", () => {
  assert.match(source("connected.css"), /a:is\(\.ld-page \.ld-back, \.ct-portfolio-back, \.prm-back\) \{ display: inline-block/);
});
