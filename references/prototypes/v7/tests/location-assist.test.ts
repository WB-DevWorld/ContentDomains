import test from "node:test";
import assert from "node:assert/strict";
import {
  locationIssue,
  suggestPlace,
} from "../src/features/studio/nearby-place.ts";

test("a precise reading near a sourced centre returns only the confirmable place labels", () => {
  const near = suggestPlace({
    latitude: 5.55985,
    longitude: -0.2127,
    accuracy: 45,
  });
  assert.deepEqual(near, { country: "GH", name: "Adabraka", parent: "Accra" });
  assert.deepEqual(
    suggestPlace({ latitude: 6.51401, longitude: 3.37377, accuracy: 20 }),
    { country: "NG", name: "Yaba", parent: "Lagos" },
  );
});
test("broad, invalid, unsupported and borderline readings never guess a locality", () => {
  for (const coords of [
    { latitude: 5.55985, longitude: -0.2127, accuracy: 1500 },
    { latitude: 5.56165, longitude: -0.2127, accuracy: 80 },
    { latitude: 5.63, longitude: -0.18, accuracy: 8 },
    { latitude: 95, longitude: 0, accuracy: 10 },
    { latitude: 0, longitude: 181, accuracy: 20 },
    { latitude: 5.55985, longitude: -0.2127, accuracy: NaN },
    { latitude: 5.55985, longitude: -0.2127, accuracy: 0 },
  ])
    assert.equal(suggestPlace(coords), undefined);
});
test("permission refusal, timeout and unavailable positioning keep manual entry available", () => {
  for (const code of [1, 2, 3]) assert.match(locationIssue(code), /enter/i);
});
