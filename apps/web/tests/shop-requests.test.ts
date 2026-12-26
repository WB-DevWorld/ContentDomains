import assert from "node:assert/strict";
import test from "node:test";
import { readQuantity, requestLine, requestPath } from "../src/features/connected/shop-requests.ts";
import { deliverySentence } from "../src/features/connected/shop-journey.ts";
import { inWords } from "../src/features/connected/shop-delivery.ts";
import { priceAt, shownSteps, stepWords } from "../src/features/connected/shop-steps.ts";

test("the form opens with what the page before it knows", () => {
  assert.equal(requestPath({}), "/shop/request/");
  assert.equal(requestPath({ productId: "woo-1", quantity: 1 }), "/shop/request/?product=woo-1");
  assert.equal(requestPath({ title: "edge brush & comb", quantity: 20 }), "/shop/request/?title=edge+brush+%26+comb&quantity=20");
});
test("a number is read as it is meant, and nothing else is", () => {
  assert.deepEqual(["20", " 1,000 ", "100000"].map(readQuantity), [20, 1000, 100000]);
  assert.deepEqual(["", "0", "-2", "1.5", "ten", "100001"].map(readQuantity), [null, null, null, null, null, null]);
});
test("a request in one line keeps its calendar day everywhere", () => {
  assert.equal(requestLine({ quantity: 1200, forBusiness: true, area: "Osu", neededBy: "2027-01-10" }), "1,200 · for a business · Osu · by 10 Jan 2027");
  assert.equal(requestLine({ quantity: 1, forBusiness: false, area: null, neededBy: null }), "1");
});
test("the price of one follows the number, and stays the listed price without steps", () => {
  const steps = [{ from: 1, to: 5, price: 20 }, { from: 6, to: 11, price: 18 }, { from: 12, to: null, price: 15.5 }];
  assert.deepEqual([1, 5, 6, 11, 12, 99].map(n => priceAt({ price: 20, steps }, n)), [20, 20, 18, 18, 15.5, 15.5]);
  assert.equal(priceAt({ price: 20 }, 50), 20);
  assert.deepEqual([...steps, { from: 1, to: 1, price: 1 }].map(stepWords), ["1 to 5", "6 to 11", "12 or more", "1"]);
});
test("the last step ends where the wholesale price begins", () => {
  const steps = [{ from: 1, to: 5, price: 20 }, { from: 6, to: null, price: 18 }];
  assert.deepEqual(shownSteps(steps, 31).map(stepWords), ["1 to 5", "6 to 30"]);
  assert.deepEqual(shownSteps(steps, 6).map(stepWords), ["1 to 5"]);
  assert.equal(shownSteps(steps), steps);
  assert.equal(requestPath({ productId: "woo-1", quantity: 31, business: true }), "/shop/request/?product=woo-1&quantity=31&business=1");
});
test("nothing promises delivery of what can only be collected", () => {
  assert.equal(deliverySentence([{ store: { mode: "sell" }, pickupOnly: true }], { deliveryCountries: ["GH"], pickupEnabled: true, pickupDesk: "Desk", countries: { GH: "Ghana" }, deliveryAreas: ["Osu"] }), "");
});
test("names are read as a list", () => {
  assert.deepEqual([[], ["A"], ["A", "B"], ["A", "B", "C"]].map(inWords), ["", "A", "A and B", "A, B and C"]);
});
