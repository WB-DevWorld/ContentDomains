import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { slideGesture, slideIndex } from "../src/features/feed/slide.ts";
import { looks } from "../src/data/catalog.ts";

test("Horizontal swipes work in both directions without stealing vertical scrolling", () => {
  assert.equal(slideGesture(-80, 9), 1);
  assert.equal(slideGesture(90, 30), -1);
  for (const [dx, dy] of [
    [0, 0],
    [43, 0],
    [50, 0],
    [60, -40],
    [65, 110],
    [-86, 88],
  ]) {
    assert.equal(slideGesture(dx, dy), 0);
  }
});
test("Photo movement wraps in both directions, including a single photo", () => {
  assert.equal(slideIndex(2, 1, 3), 0);
  assert.equal(slideIndex(0, -1, 3), 2);
  assert.equal(slideIndex(1, -1, 3), 0);
  assert.equal(slideIndex(0, 1, 1), 0);
});
test("Every sample has a spoken source, text alternative and usable waveform", () => {
  const data = JSON.parse(readFileSync("src/data/narrations.json", "utf8"));
  assert.deepEqual(
    Object.keys(data).sort(),
    looks.map((look) => look.slug).sort(),
  );
  for (const { slug } of looks) {
    const voice = data[slug];
    assert.ok(
      voice.transcript.trim() && voice.audio.startsWith("/media/"),
      slug,
    );
    assert.ok(Number.isFinite(voice.seconds) && voice.seconds >= 60, slug);
    assert.equal(voice.waveform.length, 29, slug);
    assert.ok(
      voice.waveform.every(
        (bar: number) => Number.isFinite(bar) && bar > 0 && bar < 32,
      ),
      slug,
    );
    assert.ok(new Set(voice.waveform).size > 1, slug);
  }
});
