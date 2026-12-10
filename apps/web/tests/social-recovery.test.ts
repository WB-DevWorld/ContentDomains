import test from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../src/features/connected/api.ts";
import { uncertainSocialWrite, unconfirmedSocialWrite } from "../src/features/connected/social-recovery.ts";

test("a lost social write is read back and every other outcome stays unconfirmed", () => {
  assert.equal(uncertainSocialWrite(new ApiError("slow", 0, "request_timeout")), true);
  assert.equal(uncertainSocialWrite(new ApiError("down", 0, "connection_failed")), true);
  assert.equal(uncertainSocialWrite(new ApiError("This follow is unavailable.", 403, "forbidden")), false);
  assert.equal(uncertainSocialWrite(new ApiError("This item is unavailable.", 404)), false);
  assert.equal(uncertainSocialWrite(Object.assign(new Error("aborted"), { name: "AbortError" })), false);
  assert.match(unconfirmedSocialWrite, /could not confirm/i);
});
