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
