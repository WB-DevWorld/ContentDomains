import test from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../src/features/connected/api.ts";
import { socialReadDecision, uncertainSocialWrite, unconfirmedSocialWrite } from "../src/features/connected/social-recovery.ts";

test("a lost social write is read back and every other outcome stays unconfirmed", () => {
  assert.equal(uncertainSocialWrite(new ApiError("slow", 0, "request_timeout")), true);
  assert.equal(uncertainSocialWrite(new ApiError("down", 0, "connection_failed")), true);
  assert.equal(uncertainSocialWrite(new ApiError("This follow is unavailable.", 403, "forbidden")), false);
  assert.equal(uncertainSocialWrite(new ApiError("This item is unavailable.", 404)), false);
  assert.equal(uncertainSocialWrite(Object.assign(new Error("aborted"), { name: "AbortError" })), false);
  assert.match(unconfirmedSocialWrite, /could not confirm/i);
  assert.equal(socialReadDecision(true, { liked: true }), "apply");
  assert.equal(socialReadDecision(true, null), "uncertain");
  assert.equal(socialReadDecision(false, { liked: true }), "ignore");
  assert.equal(socialReadDecision(false, null), "ignore");
});
