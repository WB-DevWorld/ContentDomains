import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { addToPost, ownWorkCollection, OWN_WORK_COLLECTION, pickForPost, withNewUploads } from "../src/features/connected/studio-start.ts";

const read = (path: string) => readFileSync(new URL("../src/features/connected/" + path, import.meta.url), "utf8");

test("new uploads join the post once, in order, and never push out what is chosen (M-174)", () => {
  assert.deepEqual(addToPost([], ["a", "b"], 4), ["a", "b"]);
  assert.deepEqual(addToPost(["a"], ["a", "b"], 4), ["a", "b"]);
  assert.deepEqual(addToPost(["a", "b", "c"], ["d", "e"], 4), ["a", "b", "c", "d"]);
  assert.deepEqual(addToPost(["a", "b", "c", "d"], ["e"], 4), ["a", "b", "c", "d"]);
  // A post that already holds more than the limit is not cut by an upload.
  assert.deepEqual(addToPost(["a", "b", "c"], ["d"], 2), ["a", "b", "c"]);
});

test("files picked together stop at the room left for photos and clips; recordings always pass", () => {
  const kindOf = (name: string) => name.startsWith("p") ? "image" : name.startsWith("v") ? "video" : name.startsWith("a") ? "audio" : undefined;
  assert.deepEqual(pickForPost(["p1", "v1", "a1", "p2"], 2, kindOf), ["p1", "v1", "a1"]);
  // A file Matlao can't take is kept, so the member is told about it.
  assert.deepEqual(pickForPost(["x1", "p1"], 1, kindOf), ["x1", "p1"]);
});

test("a new upload shows before the library list has it, and the list wins once it does", () => {
  const sent = { id: "new", status: "uploaded" };
  assert.deepEqual(withNewUploads([{ id: "old", status: "ready" }], [sent]).map(item => item.id), ["new", "old"]);
  assert.deepEqual(withNewUploads([{ id: "new", status: "failed" }], [sent]), [{ id: "new", status: "failed" }]);
});

test("a post without a chosen collection goes in My work, as the server names it (M-174)", () => {
  assert.equal(ownWorkCollection([{ id: "1", name: "Braids" }, { id: "2", name: "my WORK" }])?.id, "2");
  assert.equal(ownWorkCollection([]), undefined);
  const service = readFileSync(new URL("../../api/src/content/content.service.ts", import.meta.url), "utf8");
  assert.ok(service.includes(`OWN_WORK_COLLECTION = '${OWN_WORK_COLLECTION}'`));
  assert.match(read("Studio.tsx"), /collectionId: collectionId \|\| null, domainId/);
});

test("the voice rule is unchanged: only a take of the full length is added by itself (M-174)", () => {
  assert.match(read("Studio.tsx"), /const minimum = account\.plan === "Ultra" \? 30 : 60;/);
  assert.match(read("NarrationRecorder.tsx"), /else if \(mounted\.current && \(seconds \?\? recorded\) >= minimum\) void send\(next\);/);
});

test("a post is never sent while its files are still on their way", () => {
  assert.match(read("Studio.tsx"), /!place \|\| !rights \|\| uploading\) \{/);
  assert.match(read("Studio.tsx"), /: uploading \? "Your files are still uploading\."/);
  assert.match(read("Studio.tsx"), /disabled=\{busy \|\| Boolean\(submitWaits\)\}/);
});

test("Studio says that a post in a collection that is not public is itself public (M-174)", () => {
  // createPost gives every new post its own public setting, whatever the collection's is.
  assert.match(read("Studio.tsx"), /This collection is not public, but a new post in it is: everyone will be able to see this post\./);
  assert.doesNotMatch(read("Studio.tsx"), /only the people who can see it will see this post/);
});
