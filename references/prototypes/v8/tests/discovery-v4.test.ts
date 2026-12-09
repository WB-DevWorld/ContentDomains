import assert from "node:assert/strict";
import test from "node:test";
import { filterLooks, looks } from "../src/data/catalog.ts";
import {
  rankForViewer,
  relatedWorks,
  shuffledIds,
} from "../src/features/discovery/ranking.ts";

test("hashtag lookup is exact and composes with category and locality", () => {
  assert.deepEqual(
    filterLooks(looks, "#parting", "Braids", "Osu").map((p) => p.slug),
    ["soft-knotless-braids"],
  );
  assert.equal(filterLooks(looks, "#part", "All looks", "").length, 0);
});
test("separate discovery reasons exclude the current work and hidden candidates", () => {
  const current = looks[0];
  const pool = looks.filter((p) => p.makerSlug !== "esi-owusu");
  const groups = relatedWorks(current, pool);
  const items = groups.flatMap((g) => g.items);
  assert.ok(groups[0].items.every((p) => p.makerSlug === current.makerSlug));
  assert.ok(groups.some((g) => g.title === "Explore something different"));
  assert.ok(
    items.every((p) => p.slug !== current.slug && p.makerSlug !== "esi-owusu"),
  );
  assert.equal(new Set(items.map((p) => p.slug)).size, items.length);
});
test("surprise order is a permutation and keeps filtered selections in random order", () => {
  const ids = looks.map((p) => p.slug);
  const shuffled = shuffledIds(ids, () => 0.2);
  assert.deepEqual([...shuffled].sort(), [...ids].sort());
  assert.notDeepEqual(shuffled, ids);
  const eligible = filterLooks(looks, "", "Cuts", "Adabraka");
  const after = shuffled.filter((id) => eligible.some((p) => p.slug === id));
  assert.equal(after.length, eligible.length);
});

test("For you uses optional interests and follows and leaves guest editorial order stable", () => {
  assert.deepEqual(rankForViewer(looks, [], [], [], looks), looks);
  const personal = rankForViewer(looks, ["Cuts"], ["kojo-asare"], [], looks);
  assert.equal(personal[0].makerSlug, "kojo-asare");
  assert.ok(personal.slice(0, 3).every((p) => p.category === "Cuts"));
});
