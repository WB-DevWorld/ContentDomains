import test from "node:test";
import assert from "node:assert/strict";
import { ANOTHER_PLACE, placeDetails, placeWords, whereTo, type DeliveryChoice, type SavedPlace } from "../src/features/connected/shop-delivery.ts";

// M-243: nothing is filled in that the member did not choose.
const way = (kind: DeliveryChoice["kind"]): DeliveryChoice => ({ code: kind, kind, method: kind === "pickup" ? "pickup" : "delivery", title: kind, description: "", price: 1 });
const place = (id: string, more: Partial<SavedPlace> = {}): SavedPlace => ({ id, kind: "address", name: id, area: "Labone", address: "12 Palm Street", phone: "+233241234567", usual: false, ...more });
const areas = ["Labone", "Osu"];

test("with saved addresses the member is asked, unless one is picked or marked as usual", () => {
  const [home, work] = [place("home"), place("work", { area: "Osu" })];
  assert.deepEqual(whereTo(way("same-day"), [], "", areas), { list: [], place: null, missing: null, gone: false }, "without any, checkout is as it was");
  assert.equal(whereTo(way("same-day"), [home], "", areas).missing?.field, "place", "not even the only one is taken silently");
  assert.equal(whereTo(way("same-day"), [home, work], "work", areas).place?.id, "work");
  assert.equal(whereTo(way("same-day"), [home, { ...work, usual: true }], "", areas).place?.id, "work");
  assert.equal(whereTo(way("same-day"), [home, { ...work, usual: true }], "home", areas).place?.id, "home", "the pick wins over the usual one");
  assert.deepEqual(whereTo(way("same-day"), [{ ...home, usual: true }], ANOTHER_PLACE, areas), { list: [{ ...home, usual: true }], place: null, missing: null, gone: false });
});

test("a picked address that is gone is asked for again, never replaced by the usual one", () => {
  const read = whereTo(way("next-day"), [place("home", { usual: true })], "removed", areas);
  assert.equal(read.place, null); assert.equal(read.missing?.field, "place"); assert.equal(read.gone, true);
  // The last one of its kind: checkout shows empty fields, and not where the last order went.
  assert.deepEqual(whereTo(way("next-day"), [], "removed", areas), { list: [], place: null, missing: null, gone: true });
  assert.equal(whereTo(way("pickup"), [], "removed", areas).gone, false);
});

test("a street and a bus station are never mixed up", () => {
  const [home, bus] = [place("home", { usual: true }), place("bus", { kind: "station", area: "Tamale", address: "VIP, Circle", usual: true })];
  assert.deepEqual(whereTo(way("station"), [home, bus], "home", areas).list.map(p => p.id), ["bus"]);
  assert.equal(whereTo(way("station"), [home, bus], "home", areas).place?.id, "bus", "another way starts from its own usual place");
  assert.deepEqual(whereTo(way("pickup"), [home, bus], "home", areas), { list: [], place: null, missing: null, gone: false });
  assert.deepEqual(placeDetails(bus), { town: "Tamale", station: "VIP, Circle", phone: "+233241234567" });
  assert.equal(placeWords(bus), "VIP, Circle station to Tamale"); assert.equal(placeWords(home), "12 Palm Street, Labone");
});

test("an area the shop has left stays in the list but is not ordered to", () => {
  const old = place("old", { area: "Gone", usual: true });
  assert.equal(whereTo(way("same-day"), [old], "", areas).place, null);
  assert.match(whereTo(way("same-day"), [old], "old", areas).missing!.text, /don’t deliver to Gone any more/);
});
