import test from "node:test";
import assert from "node:assert/strict";
import { looks } from "../src/data/catalog.ts";
import { editorialAccounts } from "../src/features/community/seed.ts";
import {
  profilePath,
  portfolioCollections,
} from "../src/features/profile/portfolio.ts";
import type { DevicePost } from "../src/features/local-posts/post-store.ts";

const maker = "abena-quaye";
const seeded = looks.filter((look) => look.makerSlug === maker);
const fresh: DevicePost = {
  id: seeded[0].slug,
  ownerId: maker,
  country: "GH",
  domain: "Hair",
  locality: "Accra",
  title: "Today’s finish",
  collection: seeded[0].collection,
  category: "Styling",
  deviceVisible: true,
  caption: "",
  alt: "",
  seconds: 60,
  mediaKind: "image",
  createdAt: 3,
  updatedAt: 3,
  sourceRevision: 1,
  revision: 1,
};

test("one maker collection combines original fixture and newly published work with independent stable post links", () => {
  const other = { ...fresh, ownerId: "salon" };
  const another = { ...fresh, id: "separate", collection: "Earlier work" };
  const merged = portfolioCollections(maker, [fresh, other, another], []);
  assert.equal(merged.size, 2);
  const shared = merged.get(fresh.collection)!;
  assert.equal(shared.length, seeded.length + 1);
  assert.equal(new Set(shared.map((item) => item.key)).size, shared.length);
  assert.deepEqual(
    shared.map((item) => item.href),
    [
      "/post/?owner=" + maker + "&id=" + fresh.id,
      ...seeded.map((look) => "/look/" + look.slug + "/"),
    ],
  );
  assert.deepEqual(
    merged.get("Earlier work")?.map((item) => item.title),
    [another.title],
  );
});

test("public portfolios exclude moderated and legacy private work while the management view retains the owner's private work", () => {
  const legacy = {
    ...fresh,
    ownerId: undefined,
    deviceVisible: undefined,
    collection: "Practice",
  };
  const hidden = {
    ...fresh,
    ownerId: "personal",
    id: "hidden",
    collection: "Practice",
  };
  const hiddenIds = [seeded[0].slug, "device:personal:hidden"];
  assert.equal(
    portfolioCollections("personal", [legacy, hidden], hiddenIds).size,
    0,
  );
  assert.deepEqual(
    portfolioCollections("personal", [legacy, hidden], hiddenIds, true)
      .get("Practice")
      ?.map((item) => item.detail),
    ["Only you", "Hidden from public view"],
  );
  assert.ok(
    portfolioCollections(maker, [legacy], hiddenIds)
      .get(fresh.collection)
      ?.every((item) => item.key !== seeded[0].slug),
  );
});

test("both profile entry points can target the same encoded collection; non-catalogue identities have working collection addresses", () => {
  const special = "Bobs & curls #1/2";
  assert.equal(
    profilePath(maker, special),
    "/maker/abena-quaye/#collection=Bobs%20%26%20curls%20%231%2F2",
  );
  assert.equal(
    profilePath("personal", special),
    "/post/?owner=personal&collection=Bobs%20%26%20curls%20%231%2F2",
  );
  assert.equal(profilePath("salon"), "/post/?owner=salon");
  assert.equal(
    profilePath(editorialAccounts[0].id),
    "/community/?account=" + editorialAccounts[0].id,
  );
});

test("work from the same area appears once across recorded country codes and catalogue country names", () => {
  const mixed = portfolioCollections(
    maker,
    [{ ...fresh, locality: "Osu", country: "GH" }],
    [],
  );
  const labels = [
    ...new Set(mixed.get("Finishing touches")!.map((item) => item.area)),
  ];
  assert.deepEqual(labels, ["Osu, Ghana"]);
});
