import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");

test("Promote can be found from the account menu, settings, membership and every public post", () => {
  assert.match(read("menu-groups.ts"), /href: "\/promote\/", label: "Promote a post"/);
  assert.match(read("Account.tsx"), /<strong>Promotions<\/strong>[^\n]*href="\/promote\/"/);
  assert.match(read("Membership.tsx"), /aria-label="Post tools"[^\n]*href="\/promote\/">Promotions/);
  const post = read("Post.tsx");
  assert.match(post, /\{post\.status === "published" && !post\.visibility && canPromote && <p className="ld-promote-owner">/);
  assert.match(post, /"\/api\/promotions\/posts\/" \+ encodeURIComponent\(post\.id\)/, "asks whether the creator allows it");
  assert.match(post, /<summary>Post details<\/summary>[\s\S]*Promote this post/, "v10 link inside Post details stays");
});

test("Promote explains what to do when there is no public post to promote", () => {
  assert.match(read("Promote.tsx"), /href="\/studio\/">Create a post<\/Link>/);
});

test("Promote promises no refund after delivery and offers an extension instead (M-099)", () => {
  for (const file of ["PromoteFlow.tsx", "PromoteResults.tsx", "PromoteSeveral.tsx", "PromoteHow.tsx", "promote-shared.tsx"]) assert.doesNotMatch(read(file), /full payment back|instead of a refund/, file);
  assert.match(read("PromoteResults.tsx"), /to use the \{formatMinor\(c\.currency, c\.unspentMinor\)\} left/);
  assert.match(read("promote-shared.tsx"), /If we don’t approve it, the full amount goes to your Matlao wallet\. Payments are not refunded as cash/);
  // The rule stands beside every place that takes a payment.
  for (const file of ["PromoteFlow.tsx", "PromoteSeveral.tsx"]) assert.match(read(file), /<PayRules /, file);
});
