import assert from "node:assert/strict";
import test from "node:test";
import { devicePushNow, offersPush, pushOfferKey } from "../src/features/connected/push-offer.ts";

const wanted = { settings: { enquiries: true }, rules: { on: true } };

test("notifications are offered once, and only where they can work and are wanted", () => {
  assert.equal(offersPush("off", null, wanted, "enquiry"), true);
  assert.equal(offersPush("install-first", null, wanted, "order"), true);
  assert.equal(offersPush("off", "1798700000000", wanted, "order"), false, "one offer for enquiries and orders together");
  for (const device of ["on", "blocked", "unsupported"] as const) assert.equal(offersPush(device, null, wanted, "enquiry"), false);
  assert.equal(offersPush("off", null, { settings: { enquiries: true }, rules: { on: false } }, "enquiry"), false, "Matlao is not sending");
  assert.equal(offersPush("off", null, { settings: { enquiries: false }, rules: { on: true } }, "enquiry"), false, "they switched enquiries off");
  assert.equal(offersPush("off", null, { settings: { enquiries: false } }, "order"), true);
  assert.notEqual(pushOfferKey("a"), pushOfferKey("b"));
});

test("a device counts as on only while Matlao still sends to it for this account", () => {
  assert.equal(devicePushNow("on", "mine", ["other", "mine"]), "on");
  assert.equal(devicePushNow("on", "mine", ["other"]), "off");
  assert.equal(devicePushNow("on", "mine", undefined), "on", "an answer without the list says nothing");
  assert.equal(devicePushNow("blocked", null, []), "blocked");
});
