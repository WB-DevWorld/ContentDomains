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

test("long threads page each level and reveal a deep addressed reply through a removed parent", async () => {
  const { commentPage, commentPathIds, topLevelPageSize, replyPageSize } =
    await import("../src/features/social/thread-model.ts");
  const thread: import("../src/features/social/thread-model.ts").ThreadComment[] =
    [];
  function insert(id: string, parentId: string | null, deleted = false) {
    thread.push({
      id,
      parentId,
      author: "Reader",
      body: deleted ? "" : "Message",
      local: true,
      createdAt: thread.length,
      deleted,
    });
  }
  for (let i = 0; i < 200; i++) {
    const root = "local:root" + i;
    insert(root, null);
    for (let j = 0; j < 9; j++) {
      const reply = root + "/reply" + j;
      insert(reply, root, i === 199 && j === 8);
      for (let k = 0; k < 9; k++) insert(reply + "/child" + k, reply);
    }
  }
  const groups = displayThread([], thread),
    byId = new Map(thread.map((c) => [c.id, c]));
  const first = commentPage(groups, topLevelPageSize, new Set());
  assert.equal(first.visible.length, 8);
  assert.equal(first.remaining, 192);
  const target = "local:root199/reply8/child8",
    path = commentPathIds(target, byId);
  assert.deepEqual(
    [...path],
    [target, "local:root199/reply8", "local:root199"],
  );
  const roots = commentPage(groups, topLevelPageSize, path);
  assert.equal(roots.visible.length, 9);
  assert.equal(roots.remaining, 191);
  const replies = commentPage(
    roots.visible.at(-1)!.children,
    replyPageSize,
    path,
  );
  assert.equal(replies.visible.length, 3);
  assert.equal(replies.visible.at(-1)!.parent.deleted, true);
  const leaf = commentPage(
    replies.visible.at(-1)!.children,
    replyPageSize,
    path,
  );
  assert.equal(leaf.visible.at(-1)!.parent.id, target);
  assert.equal(leaf.remaining, 6);
  const next = commentPage(
    roots.visible.at(-1)!.children,
    replyPageSize * 2,
    path,
  );
  assert.equal(next.visible.length, 5);
  assert.equal(
    new Set(next.visible.map((g) => g.parent.id)).size,
    next.visible.length,
  );
  assert.equal(commentPage(groups, groups.length, path).remaining, 0);
});
