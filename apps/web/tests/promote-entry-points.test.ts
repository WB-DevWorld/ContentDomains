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

test('Promote promises no refund after delivery and offers an extension instead (M-099)', () => {
  const page = readFileSync(new URL('../src/features/connected/Promote.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /full payment back|instead of a refund/);
  assert.match(page, /to use the \{formatMinor\(c\.currency, c\.unspentMinor\)\} left/);
  assert.match(page, /Payments are not refunded; if staff decline a campaign before it runs, the full amount goes to your Matlao wallet/);
});
