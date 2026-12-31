import assert from "node:assert/strict";
import test from "node:test";
import { placeLine, stationName } from "../src/features/connected/shop-delivery.ts";
import { stockWords } from "../src/features/connected/shop-helpers.ts";
import { orderWork, type AdminOrder } from "../src/features/connected/shop-work.ts";
import { quantityIssue } from "../src/features/connected/shop-requests.ts";
import { compareLabel } from "../src/features/connected/shop-compare.ts";

test("a bus station is called a station once", () => {
  assert.deepEqual(["Circle", "Neoplan, Circle", " Circle "].map(stationName), ["Circle station", "Neoplan, Circle station", "Circle station"]);
  assert.deepEqual(["VIP Station", "vip station", "VIP STATION.", "VIP station, Circle"].map(stationName), ["VIP Station", "vip station", "VIP STATION.", "VIP station, Circle"]);
  assert.equal(stationName("Workstation"), "Workstation station", "only the word itself counts");
});
test("the member and the staff read the same station", () => {
  const deliveryOption = { code: "delivery-station", name: "" };
  assert.equal(placeLine({ method: "delivery", area: "Tamale", address: "VIP Station", phone: null, deliveryOption }), "VIP Station to Tamale");
  assert.equal(placeLine({ method: "delivery", area: "Tamale", address: "Circle", phone: null, deliveryOption }), "Circle station to Tamale");
  const send = (address: string | null) => orderWork({ task: "send", stage: "preparing", method: "delivery", area: "Tamale", address, deliveryOption, displayName: "Ama", currency: "GHS", amountDue: 0, refunded: 0, backend: "medusa", lines: [] } as unknown as AdminOrder).how[0];
  assert.equal(send("VIP Station"), "Take it to the VIP Station for Tamale.");
  assert.equal(send("Circle"), "Take it to the Circle station for Tamale.");
  assert.equal(send(null), "Take it to the bus station for Tamale.");
});
test("the stock line explains why no more can be added", () => {
  assert.equal(stockWords(3, 0, 2), "3 left");
  assert.equal(stockWords(3, 0, 3), "You have all 3 that are left.");
  assert.equal(stockWords(3, 3, 1), "You have all 3 that are left. They are in your bag.");
  assert.equal(stockWords(3, 1, 2), "You have all 3 that are left. 1 is in your bag.");
  assert.equal(stockWords(50, 48, 2), "You have all 50 that are left. 48 are in your bag.");
  assert.equal(stockWords(3, 1, 1), "3 left · 1 in your bag");
});
test("nothing is called the member's before they chose it", () => {
  assert.equal(stockWords(1, 0, 1), "1 left");
  assert.equal(stockWords(3, 2, 1), "3 left · 2 in your bag");
  assert.equal(stockWords(1, 1, 1), "The only one left is in your bag.");
});
test("99 is the most in one bag, not what the shop has", () => {
  assert.equal(stockWords(99, 0, 99), "In stock");
  assert.equal(stockWords(500, 99, 1), "In stock · 99 in your bag");
});
test("a number the form can't take says what to write, and a very large need goes to a person", () => {
  assert.deepEqual(["10", "1,000", "100000"].map(quantityIssue), ["", "", ""]);
  assert.deepEqual(["", "0", "-2", "1.5", "ten", "1,5"].map(quantityIssue), Array(6).fill("unclear"));
  assert.deepEqual(["100001", "5,000,000"].map(quantityIssue), ["large", "large"]);
});
test("Compare says how many are chosen", () => {
  assert.deepEqual([0, 1, 4].map(compareLabel), ["Compare", "Compare, 1 product", "Compare, 4 products"]);
});
