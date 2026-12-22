import assert from "node:assert/strict";
import { test } from "node:test";
import { deviceLabel, endedNote } from "../src/features/connected/sign-ins.ts";

// M-146: seeing and ending sign-ins on other devices.
test("the result says what was signed out, also when nothing was", () => {
  assert.equal(deviceLabel({ device: null }), "Unknown device");
  assert.equal(endedNote(1, false, "Chrome on Android"), "Chrome on Android is signed out of Matlao. Matlao notifications may still show there; “Sign out everywhere else” turns them off.");
  assert.equal(endedNote(0, false, "Chrome on Android"), "Chrome on Android was already signed out. Matlao notifications may still show there; “Sign out everywhere else” turns them off.");
  assert.equal(endedNote(0, true), "No other device was signed in. Notifications are off on your other devices.");
  assert.equal(endedNote(1, true), "The other device is signed out of Matlao. Notifications are off on your other devices.");
  assert.equal(endedNote(3, true), "3 other devices are signed out of Matlao. Notifications are off on your other devices.");
});
