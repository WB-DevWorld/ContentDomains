import assert from "node:assert/strict";
import { test } from "node:test";
import { mentionBeingTyped, mentionParts, mentionsFull, withMention } from "../src/features/connected/mentions.ts";

// M-146: @mentions in comments.
test("only names the server knows become links, and the text stays exactly as written", () => {
  const text = "@Ama_k, ask @nobody_x or (@kofi_b)\nme@kofi_b.com @kofi_bee";
  const parts = mentionParts(text, [{ handle: "ama_k", accountId: "a" }, { handle: "kofi_b", accountId: "k" }]);
  assert.equal(parts.map(part => part.text).join(""), text);
  assert.deepEqual(parts.filter(part => part.accountId), [{ text: "@Ama_k", accountId: "a" }, { text: "@kofi_b", accountId: "k" }]);
  assert.deepEqual(mentionParts("@ama_k", undefined), [{ text: "@ama_k" }]);
});

test("the name being typed is found at the caret and replaced in place", () => {
  assert.deepEqual(mentionBeingTyped("Hi @ko you", 6), { start: 3, query: "ko" });
  for (const [text, caret] of [["Hi @k", 5], ["me@kofi", 7], ["Hi @kofi you", 12], ["Hi @", 4]] as const) assert.equal(mentionBeingTyped(text, caret), null);
  assert.deepEqual(withMention("Hi @ko you", 3, 6, "kofi_b"), { text: "Hi @kofi_b you", caret: 11 });
  assert.deepEqual(withMention("Hi @ko", 3, 6, "kofi_b"), { text: "Hi @kofi_b ", caret: 11 });
});

test("a comment names five people at most, not counting the name being typed", () => {
  const four = "@ama1 @ama2 @ama3 @ama4 @ama4 ", five = four + "@ama5 ";
  assert.equal(mentionsFull(four + "@ko", { start: four.length, query: "ko" }), false);
  assert.equal(mentionsFull(five + "@ko", { start: five.length, query: "ko" }), true);
});
