import test from "node:test";
import assert from "node:assert/strict";
import { pickMatches, pickOptions, placeDetail, resultCounts, resultOrder } from "../src/features/connected/pick-options.ts";
import { signInPath } from "../src/features/connected/mode.ts";

// M-223: fields that find a person or place by the start of the name, and results in a clear order.
const options = ["Benjamin Osei", "Akosua Benjamin", "Été Salon", "Ashaley Botwe"].map(name => ({ id: name, name }));
const names = (typed: string) => pickMatches(options, typed).map(option => option.name);

test("a field finds the start of a name, then the start of any word in it, with or without accents", () => {
  assert.equal(names("").length, 4);
  assert.deepEqual(names("ben"), ["Benjamin Osei", "Akosua Benjamin"]);
  assert.deepEqual(names("BOT"), ["Ashaley Botwe"]);
  assert.deepEqual(names("ete"), ["Été Salon"]);
  assert.deepEqual(names("jamin"), []);
});

test("a whole name stands first and counts by itself, unless two share it", () => {
  const known = [{ id: "e", name: "Madina Estates" }];
  const answer = [{ id: "e", name: "Madina Estates" }, { id: "m", name: "Madina" }];
  const found = pickOptions(known, answer, "madina");
  assert.deepEqual(found.options.map(option => option?.id), ["m", "e"]);
  assert.equal(found.whole?.id, "m");
  assert.equal(pickOptions([], [{ id: "1", name: "Ama Mensah" }, { id: "2", name: "Ama Mensah" }], "ama mensah").whole, null);
  assert.deepEqual(pickOptions(known, [], "").options, [null, ...known]);
});

test("a place says where it lies, and nothing twice", () => {
  assert.equal(placeDetail({ name: "Osu", parentName: "Accra", regionName: "Greater Accra", countryCode: "GH" }), "Accra, Greater Accra, Ghana");
  assert.equal(placeDetail({ name: "Accra", parentName: null, regionName: "Accra", countryCode: "GH" }), "Ghana");
});

test("people come first only for a name, and the line of numbers has the same order", () => {
  const counts = { people: 1, services: 2, posts: 24, morePosts: true };
  assert.equal(resultCounts(counts, resultOrder(true)), "1 person · 2 services · 24+ posts");
  assert.equal(resultCounts(counts, resultOrder(false)), "2 services · 24+ posts · 1 person");
  assert.equal(resultCounts({ people: 0, services: 0, posts: 0, morePosts: false }, resultOrder(false)), "0 posts");
  assert.equal(resultCounts({ people: 0, services: 0, posts: 1, morePosts: false }, resultOrder(false)), "1 post");
  assert.equal(resultCounts({ people: 20, services: 12, posts: 1, morePosts: true }, resultOrder(true)), "20+ people · 12+ services · 1+ posts");
});

test("signing in from Following leads back to Following", () => {
  assert.equal(signInPath("/?feed=following"), "/api/auth/login?returnTo=%2F%3Ffeed%3Dfollowing");
});
