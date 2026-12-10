import test from "node:test";
import assert from "node:assert/strict";
import { dedupeById } from "../src/features/connected/feed-page.ts";

test("a later For you page does not show a card that was already returned", () => {
  const first = [{ id: "returned" }, { id: "anchor" }];
  const repeated = [{ id: "returned" }];
  const older = [{ id: "older" }];
  assert.deepEqual(dedupeById([...first, ...repeated, ...older]).map((item) => item.id), ["returned", "anchor", "older"]);
  assert.deepEqual(dedupeById([...first, ...repeated, ...repeated]).map((item) => item.id), ["returned", "anchor"]);
});
