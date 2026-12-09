import test from "node:test";
import assert from "node:assert/strict";
import type { OrganicEntry } from "../src/features/feed/organic.ts";
import { feedPeople } from "../src/features/feed/people.ts";
test("The people filter includes personal, organisation, editorial and sample authors once each", () => {
  const pool = [
    { kind: "member", author: "personal", area: "Osu" },
    { kind: "member", author: "salon", area: "Osu" },
    {
      kind: "curated",
      author: "editorial-example",
      area: "Spintex",
      item: { account: { name: "My circle" } },
    },
    {
      kind: "catalogue",
      author: "ama-mensah",
      area: "Osu",
      look: { maker: "Ama Mensah" },
    },
    { kind: "member", author: "ama-mensah", area: "Osu" },
  ] as OrganicEntry[];
  assert.deepEqual(
    feedPeople(pool).map((p) => p.name),
    ["Sena Addo", "Osu Curl Club", "My circle", "Ama Mensah"],
  );
  assert.equal(
    feedPeople(pool.filter((x) => x.author !== "salon")).some(
      (p) => p.id === "salon",
    ),
    false,
  );
  assert.deepEqual(feedPeople([]), []);
});
