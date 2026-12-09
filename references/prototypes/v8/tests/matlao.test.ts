import assert from "node:assert/strict";
import test from "node:test";
import {
  attachmentIssue,
  hasFineLocality,
  narrationMinimum,
} from "../src/features/matlao/policy.ts";
import { nextOrderStage } from "../src/features/matlao/delivery.ts";
import { hasRequiredDuration } from "../src/features/studio/narration.ts";

test("only Ultra qualifies with a measured 30-second explanation", () => {
  assert.equal(narrationMinimum("Ultra"), 30);
  assert.equal(hasRequiredDuration(30, "Ultra"), true);
  assert.equal(hasRequiredDuration(29.99, "Ultra"), false);
  assert.equal(hasRequiredDuration(30, "Max"), false);
  assert.equal(hasRequiredDuration(60, "Max"), true);
});

test("the locality check rejects blank, country and sample broad-area choices", () => {
  for (const area of ["", "Ghana", "Accra", "Greater Accra"])
    assert.equal(hasFineLocality("GH", area), false);
  assert.equal(hasFineLocality("GH", "Osu"), true);
  assert.equal(hasFineLocality("GH", "Aburi"), true);
});

test("higher plans waive only the third-party geography comparison", () => {
  const eligible = {
    ownsService: true,
    relevant: true,
    permitted: true,
    placeResolved: true,
    coversPostArea: false,
  };
  assert.ok(attachmentIssue({ plan: "Basic", ...eligible }));
  assert.equal(attachmentIssue({ plan: "Plus", ...eligible }), null);
  assert.ok(
    attachmentIssue({ plan: "Pro", ...eligible, coversPostArea: true }),
  );
  assert.ok(
    attachmentIssue({ plan: "Pro", ...eligible, placeResolved: false }),
  );
  assert.equal(
    attachmentIssue({ plan: "Max", ...eligible, coversPostArea: true }),
    null,
  );
  assert.ok(attachmentIssue({ plan: "Ultra", ...eligible, permitted: false }));
  assert.ok(attachmentIssue({ plan: "Ultra", ...eligible, relevant: false }));
});

test("a declined quote enters refund pending and cannot dispatch", () => {
  const paid = nextOrderStage("checkout", "pay-goods");
  assert.equal(paid, "awaiting-quote");
  assert.equal(nextOrderStage(paid, "pay-delivery"), paid);
  const quoted = nextOrderStage(paid, "issue-quote");
  assert.equal(nextOrderStage(quoted, "accept-quote"), "delivery-due");
  assert.equal(
    nextOrderStage("delivery-due", "pay-delivery"),
    "ready-to-dispatch",
  );
  const declined = nextOrderStage(quoted, "decline-quote");
  assert.equal(declined, "refund-pending");
  assert.equal(nextOrderStage(declined, "pay-delivery"), declined);
  assert.equal(nextOrderStage(declined, "confirm-refund"), "refunded");
});
