import assert from "node:assert/strict";
import test from "node:test";
import {
  buildComment,
  displayThread,
  maxCommentLength,
  parseLocalComment,
  sampleLikes,
  sampleThread,
} from "../src/features/social/thread-model.ts";

test("replies stay attached to their post and stop at the third level and preserve who a reply addresses", () => {
  const thread = sampleThread("soft-knotless-braids"),
    [parent, reply] = thread;
  const added = buildComment(
    "local:one",
    "  Can you show the back? ",
    parent.id,
    thread,
    10,
  );
  assert.equal(added?.body, "Can you show the back?");
  const third = buildComment(
    "local:three",
    "Another reply",
    reply.id,
    thread,
    20,
  )!;
  const next = buildComment(
    "local:next",
    "Addressed reply",
    third.id,
    [...thread, third],
    30,
  )!;
  assert.equal(third.parentId, reply.id);
  assert.equal(next.parentId, reply.id);
  assert.equal(next.addressedTo, third.id);
  assert.equal(
    displayThread(thread, [third, next])[0].children[0].children.length,
    2,
  );
  assert.equal(
    buildComment(
      "local:other",
      "Reply",
      sampleThread("sculpted-coils")[0].id,
      thread,
      20,
    ),
    null,
  );
  assert.equal(buildComment("local:x", "Unknown", "missing", thread, 20), null);
  assert.equal(displayThread(thread, [added!])[0].replies.length, 2);
});
test("removed text is discarded while live replies retain their thread", () => {
  const parent = buildComment("local:a", "Question", null, [], 10)!;
  const reply = buildComment("local:b", "Reply", parent.id, [parent], 20)!;
  const removed = parseLocalComment(
    parent.id,
    JSON.stringify({ ...parent, deleted: true }),
  )!;
  assert.equal(removed.body, "");
  assert.equal(
    buildComment("local:c", "Reply", parent.id, [removed], 30),
    null,
  );
  assert.equal(displayThread([], [reply, removed])[0].replies[0].body, "Reply");
  assert.deepEqual(displayThread([], [removed]), []);
});
test("corrupt records, blank inputs and spoofed sample accounts cannot enter a local discussion", () => {
  const text = JSON.stringify({
    body: "Hi",
    parentId: null,
    createdAt: 20,
    author: "Someone else",
    local: false,
  });
  assert.equal(parseLocalComment("local:ok", text)?.author, "You");
  assert.equal(parseLocalComment("sample:x", text), null);
  assert.equal(parseLocalComment("local:x", "not json"), null);
  for (const body of [" ", "x".repeat(maxCommentLength + 1)])
    assert.equal(buildComment("local:new", body, null, [], 30), null);
  assert.equal(sampleLikes("unknown-look"), 0);
  assert.deepEqual(sampleThread("unknown-look"), []);
});
