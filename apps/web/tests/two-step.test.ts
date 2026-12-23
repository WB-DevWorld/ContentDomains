import assert from "node:assert/strict";
import test from "node:test";
import { TWO_STEP_QUIET_MS, twoStepDue } from "../src/features/connected/two-step.ts";

test("the two-step reminder stays away for seven days after Not now", () => {
  const now = Date.UTC(2026, 11, 23);
  assert.equal(twoStepDue(null, now), true);
  assert.equal(twoStepDue(String(now), now), false);
  assert.equal(twoStepDue(String(now - TWO_STEP_QUIET_MS + 1), now), false);
  assert.equal(twoStepDue(String(now - TWO_STEP_QUIET_MS), now), true);
  assert.equal(twoStepDue("broken", now), true);
  assert.equal(twoStepDue(String(now + 1000), now), true);
});
