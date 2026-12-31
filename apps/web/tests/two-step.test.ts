import assert from "node:assert/strict";
import test from "node:test";
import { takeTwoStepOutcome, TWO_STEP_QUIET_MS, twoStepDue, twoStepMessage, twoStepPath } from "../src/features/connected/two-step.ts";

test("the two-step reminder stays away for seven days after Not now", () => {
  const now = Date.UTC(2026, 11, 23);
  assert.equal(twoStepDue(null, now), true);
  assert.equal(twoStepDue(String(now), now), false);
  assert.equal(twoStepDue(String(now - TWO_STEP_QUIET_MS + 1), now), false);
  assert.equal(twoStepDue(String(now - TWO_STEP_QUIET_MS), now), true);
  assert.equal(twoStepDue("broken", now), true);
  assert.equal(twoStepDue(String(now + 1000), now), true);
});

test("the way to AccessLobby carries this page, and its answer is taken off the address again", () => {
  assert.equal(twoStepPath("/account/?tab=plan#bill"), "/api/auth/two-step?returnTo=%2Faccount%2F%3Ftab%3Dplan%23bill");
  assert.deepEqual(takeTwoStepOutcome("https://matlao.example/account/?tab=plan&two_step=on#bill"), { outcome: "on", rest: "/account/?tab=plan#bill" });
  assert.deepEqual(takeTwoStepOutcome("https://matlao.example/?two_step=%3Cb%3E"), { outcome: null, rest: "/" });
});

test("it says two-step sign-in is on only when the server says so too", () => {
  assert.match(twoStepMessage("on", true), /^Two-step sign-in is on\. We’ll ask for a code/);
  assert.match(twoStepMessage("on", false), /^We couldn’t confirm/);
  assert.match(twoStepMessage("unknown", false), /^We couldn’t confirm/);
  assert.match(twoStepMessage("other", false), /nothing changed for your account/);
  assert.equal(twoStepMessage("cancelled", false), "");
  assert.equal(twoStepMessage(null, true), "");
});
