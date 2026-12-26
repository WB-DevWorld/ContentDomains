import assert from "node:assert/strict";
import { test } from "node:test";
import { newPhoneTopic, partState, splitEmails } from "../src/features/connected/alerts-rules.ts";

// M-172: Admin > Alerts.
test("addresses are read from lines, spaces or commas, once each", () => {
  assert.deepEqual(splitEmails(" Ops@example.test\nama@example.test, ops@example.test ;\n"), ["ops@example.test", "ama@example.test"]);
  assert.deepEqual(splitEmails("  \n"), []);
});
test("a phone topic is long, random and accepted by the server", () => {
  const topics = new Set(Array.from({ length: 200 }, () => newPhoneTopic()));
  assert.equal(topics.size, 200);
  for (const topic of topics) assert.match(topic, /^[A-Za-z0-9_-]{20,64}$/);
});
test("a part says in words how it is", () => {
  const part = { name: "backup", label: "The database backup", state: "ok" as const, detail: "", heardAt: "", okAt: null };
  assert.equal(partState(part), "Working");
  assert.equal(partState({ ...part, state: "failed", detail: "exit 1" }), "Failed: exit 1");
});
