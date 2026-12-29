import assert from "node:assert/strict";
import test from "node:test";
import { widerHref, widerLabel } from "../src/features/connected/explore-wider.ts";

test("EA-239: the wider search keeps the look, style, subject, price and visit, and drops the place", () => {
  const wider = { place: "Ghana", look: "knotless", q: "knotless in Ghana" };
  assert.equal(widerHref(wider, { style: "Braids", domain: "hair", filters: { maxPrice: 200, homeVisits: true } }), "/explore/?q=knotless+in+Ghana&style=Braids&maxPrice=200&home=1");
  assert.equal(widerHref(wider, { style: "", domain: "all" }), "/explore/?q=knotless+in+Ghana&domain=all");
  assert.equal(widerLabel(wider, "Braids"), "See “knotless” in all of Ghana");
  assert.equal(widerLabel({ place: "Ghana", look: "" }, "Braids"), "See Braids in all of Ghana");
  assert.equal(widerLabel({ place: "Ghana", look: "" }, ""), "Look in all of Ghana");
});
