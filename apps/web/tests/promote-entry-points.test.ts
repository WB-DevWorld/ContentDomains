import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");

test("Promote can be found from the account menu, settings, membership and every public post", () => {
  assert.match(read("Shell.tsx"), /href="\/promote\/"[^\n]*Promote a post/);
  assert.match(read("Account.tsx"), /<strong>Promotions<\/strong>[^\n]*href="\/promote\/"/);
  assert.match(read("Membership.tsx"), /aria-label="Post tools"[^\n]*href="\/promote\/">Promotions/);
  const post = read("Post.tsx");
  assert.match(post, /\{post\.status === "published" && !post\.visibility && canPromote && <p className="ld-promote-owner">/);
  assert.match(post, /"\/api\/promotions\/posts\/" \+ encodeURIComponent\(post\.id\)/, "asks whether the creator opted in (M-091)");
  assert.match(post, /<summary>Post details<\/summary>[\s\S]*Promote this post/, "v10 link inside Post details stays");
});

test("Promote explains what to do when there is no public post to promote", () => {
  const page = read("Promote.tsx");
  assert.match(page, /!postId \? <div className="pr-empty">/);
  assert.match(page, /href="\/studio\/">Create a post<\/Link>/);
});
