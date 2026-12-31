import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { MediaItem } from "../src/features/connected/contracts.ts";
import { hiddenFromVisitors, listed, photoAddress, photoLine, photosToShow, photoWait, stillNeeded } from "../src/features/connected/offering-photos.ts";

const read = (path: string) => readFileSync(new URL("../src/features/connected/" + path, import.meta.url), "utf8");
const photo = (id: string, extra: Partial<MediaItem> = {}): MediaItem => ({ id, kind: "image", status: "ready", url: `/api/media/${id}/content`, ...extra });

test("the picker draws the picture of every photo, small for a phone's data", () => {
  assert.equal(photoAddress(photo("a")), "/api/media/a/content?size=small");
  assert.equal(photoAddress(photo("a", { smallUrl: "/api/media/a/content?offeringId=o&size=small" })), "/api/media/a/content?offeringId=o&size=small");
  assert.equal(photoAddress(photo("a", { url: undefined, status: "processing" })), undefined);
  assert.equal(photoAddress(photo("a", { url: "javascript:alert(1)" })), undefined);
  assert.match(read("OfferingPhotos.tsx"), /<img src=\{picture\}/);
  assert.match(read("OwnOfferings.tsx"), /<OfferingPhotos /);
});

test("the choice holds the library, a photo sent a moment ago and what the offering already shows, once each", () => {
  const library = [photo("a"), photo("clip", { kind: "video" }), photo("b", { status: "failed", url: undefined })];
  const ids = (sent: MediaItem[], saved: MediaItem[], left?: (item: MediaItem) => boolean) => photosToShow(library, sent, saved, left).map(item => item.id);
  assert.deepEqual(ids([], []), ["a", "b"], "a photo that failed is not left out");
  assert.deepEqual(ids([photo("new")], [photo("new"), photo("old"), photo("a")]), ["new", "old", "a", "b"]);
  assert.deepEqual(ids([], [], item => item.id === "a"), ["b"]);
  // The library's word wins over what the upload said.
  assert.equal(photosToShow([photo("new")], [photo("new", { status: "uploaded" })], [])[0]!.status, "ready");
});

test("each photo says in words what it is", () => {
  assert.equal(photoLine(photo("a"), 0), "Photo 1, shown first");
  assert.equal(photoLine(photo("a"), 2), "Photo 3");
  assert.equal(photoLine(photo("a"), -1), "");
  assert.equal(photoLine(photo("a", { status: "processing" }), 0), "Getting ready…");
  assert.equal(photoLine(photo("a", { status: "uploaded" }), -1), "Getting ready…");
  assert.equal(photoLine(photo("a", { status: "failed" }), -1), "Couldn’t be used");
  assert.equal(photoLine(photo("a", { status: "pending" }), -1), "Upload not finished");
  assert.equal(photoLine(photo("a", { privacy: { visibility: "private" } }), -1), "Private");
  assert.equal(photoLine(photo("a", { privacy: { visibility: "link" } }), -1), "Not public");
});

test("only a photo that visitors cannot open asks to be made public", () => {
  assert.equal(hiddenFromVisitors(photo("a")), false);
  assert.equal(hiddenFromVisitors(photo("a", { privacy: { visibility: "public" } })), false);
  for (const visibility of ["private", "person", "link"] as const) assert.equal(hiddenFromVisitors(photo("a", { privacy: { visibility } })), true);
  // The server treats a file that follows its post as public, and one that follows its collection by its own setting.
  assert.equal(hiddenFromVisitors(photo("a", { privacy: { visibility: "private", follows: "post" } })), false);
  assert.equal(hiddenFromVisitors(photo("a", { privacy: { visibility: "private", follows: "collection" } })), true);
  const view = read("OfferingPhotos.tsx");
  assert.match(view, /People will see it with your \{noun\}\. Make it public\?/);
  // The setting changes in one place only: behind the seller's own press.
  assert.equal(view.match(/\/visibility"/g)?.length, 1);
  assert.match(view, /onClick=\{\(\) => void makePublic\(\)\}/);
});

test("a form never goes with a photo that is half ready, and says why", () => {
  assert.equal(photoWait({ sending: 0, asking: 0, preparing: 0 }), "");
  assert.equal(photoWait({ sending: 1, asking: 1, preparing: 1 }), "A photo is still uploading.");
  assert.equal(photoWait({ sending: 3, asking: 0, preparing: 0 }), "3 photos are still uploading.");
  assert.equal(photoWait({ sending: 0, asking: 1, preparing: 1 }), "One of your photos isn’t public yet. Make it public or leave it out.");
  assert.equal(photoWait({ sending: 0, asking: 0, preparing: 1 }), "A photo is still getting ready. You can go on as soon as it is.");
  assert.match(read("OwnOfferings.tsx"), /if \(busy \|\| needed \|\| !place\) return;/);
});

test("the button's reason names what is still missing", () => {
  assert.equal(listed(["a name"]), "a name");
  assert.equal(listed(["a name", "a photo", "a place"]), "a name, a photo and a place");
  const all = { name: true, description: true, price: true, photo: true, place: true, permission: true };
  assert.equal(stillNeeded(all, ""), "");
  assert.equal(stillNeeded({ ...all, name: false, photo: false }, ""), "Still needed: a name and a photo.");
  assert.equal(stillNeeded({ ...all, permission: false }, ""), "Still needed: your permission, in the last box above.");
  assert.equal(stillNeeded({ ...all, place: false, photo: false }, "A photo is still uploading."), "Still needed: a place. A photo is still uploading.");
  assert.equal(stillNeeded(all, "A photo is still uploading."), "A photo is still uploading.");
});
