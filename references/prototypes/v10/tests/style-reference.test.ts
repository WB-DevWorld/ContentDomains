import assert from "node:assert/strict";
import test from "node:test";
import { looks } from "../src/data/catalog.ts";
import {
  photoShare,
  referenceAngle,
} from "../src/features/feed/style-reference.ts";

const post = {
  ...looks[0],
  slug: "quiet-morning",
  title: "A quiet morning",
  maker: "Sam",
  area: "Osu",
  country: "Ghana",
};
const origin = "https://example.org/?ref=private#private";

test("Each page follows the actual number of photos, independent of the post topic", () => {
  assert.equal(referenceAngle(post, 0, 1), "Photo");
  assert.equal(referenceAngle(post, 0, 3), "Photo 1 of 3");
  assert.equal(referenceAngle(post, 1, 3), "Photo 2 of 3");
  assert.equal(referenceAngle(post, 4, 5), "Photo 5 of 5");
});

test("A shared caption credits the poster and keeps the note out of the specific photo URL", () => {
  assert.deepEqual(
    photoShare(post, 1, 3, "  This made me think of you  ", origin),
    {
      title: "A quiet morning",
      text: [
        "A quiet morning · Photo 2 of 3",
        "Posted by Sam · Osu, Ghana",
        "AI-generated concept on Matlao",
        "This made me think of you",
      ].join("\n"),
      url: "https://example.org/look/quiet-morning/?photo=2",
    },
  );
});

test("A single photo keeps the canonical URL and omits blank notes", () => {
  for (const look of looks) {
    const { text, url } = photoShare(look, 0, 1, "   ", origin);
    assert.equal(text.split("\n").length, 3);
    assert.equal(url, `https://example.org/look/${look.slug}/`);
  }
});

test("Out-of-range selections fall back to the first photo in both the caption and the URL", () => {
  for (const index of [-1, 1.5, 3, NaN]) {
    const { text, url } = photoShare(post, index, 3, "", origin);
    assert.match(text, /Photo 1 of 3/);
    assert.equal(url, "https://example.org/look/quiet-morning/");
  }
});

test("The video share caption refers to the video", () => {
  const clip = looks.find((look) => look.slug === "contour-cornrows");
  assert.ok(clip);
  assert.match(photoShare(clip, 0, 1, "", origin).text, /· Video\n/);
});
