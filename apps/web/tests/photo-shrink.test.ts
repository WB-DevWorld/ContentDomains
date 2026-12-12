import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { SHRINK_MIN_BYTES, shouldShrink, shrinkSize } from "../src/features/connected/photo-shrink.ts";

test("Data Saver reduces only large JPEG and WebP photos", () => {
  assert.equal(shouldShrink({ type: "image/jpeg", size: 4_000_000 }, true), true);
  assert.equal(shouldShrink({ type: "image/webp", size: SHRINK_MIN_BYTES }, true), true);
  assert.equal(shouldShrink({ type: "image/jpeg", size: 4_000_000 }, false), false);
  assert.equal(shouldShrink({ type: "image/jpeg", size: 300_000 }, true), false);
  for (const type of ["image/png", "image/gif", "image/heic", "video/mp4", "audio/mpeg"]) assert.equal(shouldShrink({ type, size: 9_000_000 }, true), false);
});

test("reduced photos keep their shape and are never enlarged", () => {
  assert.deepEqual(shrinkSize(4032, 3024), { width: 2048, height: 1536 });
  assert.deepEqual(shrinkSize(3024, 4032), { width: 1536, height: 2048 });
  assert.deepEqual(shrinkSize(1200, 900), { width: 1200, height: 900 });
});

test("uploads reduce a fresh photo once and post photos offer full quality", () => {
  const library = readFileSync(new URL("../src/features/connected/Library.tsx", import.meta.url), "utf8");
  assert.match(library, /if \(!reservation\.current\?\.id && dataSaver\)/);
  assert.match(library, /chooseOriginal/);
  const media = readFileSync(new URL("../src/features/connected/PostMedia.tsx", import.meta.url), "utf8");
  assert.match(media, /Load full quality/);
});
