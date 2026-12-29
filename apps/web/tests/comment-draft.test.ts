import test from "node:test";
import assert from "node:assert/strict";
import { clearComments, commentIsKept, keepComment, takeComment } from "../src/features/connected/comment-draft.ts";

test("a kept comment goes back to its writer only, with the reply it was (M-196)", () => {
  const tab = Object.defineProperties({} as Record<string, string>, {
    getItem: { value: (key: string) => tab[key] ?? null }, setItem: { value: (key: string, value: string) => { tab[key] = value; } }, removeItem: { value: (key: string) => { delete tab[key]; } },
  });
  Object.assign(globalThis, { sessionStorage: tab });
  const draft = { account: "ama", body: "Lovely parts", replyTo: { id: "c1" } };
  keepComment("p1", draft);
  assert.equal(commentIsKept("p1"), true);
  assert.deepEqual(takeComment("p1", "ama"), draft);
  assert.equal(takeComment("p1", "ama"), null, "handed back once");
  keepComment("p1", draft);
  assert.equal(takeComment("p1", "kofi"), null);
  assert.equal(commentIsKept("p1"), false, "another person's visit removes it");
  keepComment("p1", draft); clearComments();
  assert.equal(commentIsKept("p1"), false);
});
