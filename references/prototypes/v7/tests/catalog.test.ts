import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { getAttachedServices, serviceOffers } from "../src/data/services.ts";
import {
  areas,
  categories,
  edits,
  filterLooks,
  looks,
  makers,
} from "../src/data/catalog.ts";

test("blank search returns all looks in editorial order", () => {
  assert.deepEqual(filterLooks(looks, "   ", "All looks", ""), looks);
});

test("search matches every term across fields regardless of order and case", () => {
  const result = filterLooks(
    looks,
    "  GHANA  ama   knotless  ",
    "All looks",
    "",
  );
  assert.deepEqual(
    result.map((look) => look.slug),
    ["soft-knotless-braids"],
  );
  assert.equal(
    filterLooks(looks, "knotless nowhere", "All looks", "").length,
    0,
  );
});

test("category and post-location filters narrow the same result set", () => {
  const matches = filterLooks(looks, "", "Braids", "Spintex");
  assert.deepEqual(
    matches.map((look) => look.slug),
    ["contour-cornrows"],
  );
  assert.deepEqual(filterLooks(looks, "", "Cuts", "Spintex"), []);
});

test("search respects an existing collection or saved selection", () => {
  const ids = new Set(["soft-knotless-braids", "sculpted-coils"]);
  const selected = looks.filter((look) => ids.has(look.slug)).reverse();
  assert.deepEqual(filterLooks(selected, "", "All looks", ""), selected);
  assert.deepEqual(filterLooks(selected, "cornrows", "All looks", ""), []);
});

test("look URLs, maker identifiers and editorial references resolve consistently", () => {
  const ids = new Set(looks.map((look) => look.slug));
  assert.equal(ids.size, looks.length);
  assert.equal(new Set(edits.map((edit) => edit.slug)).size, edits.length);
  assert.equal(
    new Set(makers.map((maker) => maker.makerSlug)).size,
    makers.length,
  );
  const makerNames = new Map(
    makers.map((maker) => [maker.makerSlug, maker.maker]),
  );
  for (const look of looks) {
    assert.match(look.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(makerNames.get(look.makerSlug), look.maker);
    assert.ok(look.collection.trim() && look.country.trim() && look.alt.trim());
    assert.ok(categories.includes(look.category) && areas.includes(look.area));
    assert.ok(
      existsSync(new URL("../public" + look.image, import.meta.url)),
      look.image,
    );
  }
  for (const edit of edits) {
    assert.ok(edit.items.length, edit.title);
    assert.equal(new Set(edit.items).size, edit.items.length);
    for (const slug of edit.items) assert.ok(ids.has(slug), slug);
    assert.ok(
      existsSync(new URL("../public" + edit.image, import.meta.url)),
      edit.image,
    );
  }
});

test("a credited look can be published with no creator service", () => {
  const bob = looks.find((look) => look.slug === "silk-press-bob");
  assert.equal(bob?.makerSlug, "abena-quaye");
  assert.deepEqual(getAttachedServices("silk-press-bob"), {
    original: null,
    alternatives: [],
  });
  for (const offer of serviceOffers) {
    assert.ok(offer.price >= 0 && offer.durationMinutes > 0);
    assert.equal(offer.currency, "GHS");
    assert.ok(offer.serviceArea && offer.country);
  }
});

test("only explicitly attached alternatives are projected onto a look", () => {
  const braids = getAttachedServices("soft-knotless-braids");
  const cornrows = getAttachedServices("contour-cornrows");
  assert.equal(braids.original?.id, "ama-braids-01");
  assert.equal(cornrows.original?.id, "esi-cornrows-01");
  assert.deepEqual(
    braids.alternatives.map((offer) => offer.id),
    ["esi-knotless-01"],
  );
  assert.deepEqual(
    cornrows.alternatives.map((offer) => offer.id),
    ["ama-cornrows-01"],
  );
  const unattached = serviceOffers.find(
    (offer) => offer.id === "esi-braids-02",
  );
  assert.equal(unattached?.category, braids.original?.category);
  assert.equal(unattached?.makerSlug, braids.alternatives[0].makerSlug);
  assert.ok(!braids.alternatives.some((offer) => offer.id === unattached?.id));
});
