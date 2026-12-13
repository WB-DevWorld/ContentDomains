import test from "node:test";
import assert from "node:assert/strict";
import { api, ApiError, errorReference, errorText, splitReference } from "../src/features/connected/api.ts";

test("a server error carries the API's reference into the shown message (M-067)", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ error: "temporarily_unavailable", message: "Please try again shortly.", reference: "3f1c2b9e-1111-4a2b-9c3d-123456789abc" }, { status: 500 });
    const failure = await api("/api/feed").catch(error => error);
    assert.ok(failure instanceof ApiError);
    assert.equal(failure.status, 500);
    assert.equal(failure.code, "temporarily_unavailable");
    assert.equal(failure.message, "This request could not be completed. Please try again.");
    assert.equal(failure.reference, "3f1c2b9e-1111-4a2b-9c3d-123456789abc");
    const shown = errorText(failure);
    assert.equal(shown, "This request could not be completed. Please try again. Reference: 3f1c2b9e-1111-4a2b-9c3d-123456789abc");
    assert.deepEqual(splitReference(shown), { text: "This request could not be completed. Please try again.", reference: "3f1c2b9e-1111-4a2b-9c3d-123456789abc" });

    globalThis.fetch = async () => Response.json({ error: "request_rejected", message: "Choose a collection." }, { status: 400 });
    const rejected = await api("/api/feed").catch(error => error);
    assert.equal(errorText(rejected), "Choose a collection.");
  } finally { globalThis.fetch = original; }
});

test("only a safe reference on a 5xx answer is shown", () => {
  assert.equal(errorReference(500, { reference: "<b>bad</b>" }), undefined);
  assert.equal(errorReference(500, { reference: "short" }), undefined);
  assert.equal(errorReference(400, { reference: "abcdefgh-1234" }), undefined);
  assert.equal(errorReference(503, { reference: "abcdefgh-1234" }), "abcdefgh-1234");
  assert.equal(errorReference(502, null), undefined);
  assert.deepEqual(splitReference("Plain message."), { text: "Plain message." });
  assert.equal(errorText(new Error("Other")), "Other");
});
