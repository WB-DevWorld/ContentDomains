import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("feed cards and the post page offer Report or block, never on the viewer's own post", () => {
  const safety = read("features/connected/Safety.tsx");
  assert.match(safety, /if \(session\?\.account\.id === author\.id\) return null;/);
  assert.match(safety, /"\/api\/posts\/" \+ encodeURIComponent\(postId\) \+ "\/reports"/);
  assert.match(safety, /"\/api\/accounts\/" \+ encodeURIComponent\(accountId\) \+ "\/block", \{ method: blocked \? "POST" : "DELETE"/);
  assert.match(read("features/connected/Feed.tsx"), /more=\{<PostSafety compact/);
  assert.match(read("features/connected/Post.tsx"), /<PostSafety postId=\{post\.id\}/);
  assert.match(read("features/connected/PostActions.tsx"), /\{more\}\n    <\/div>/);
});

test("blocked accounts, report receipts and comment deletion use the member's own endpoints", () => {
  const safety = read("features/connected/Safety.tsx");
  assert.match(safety, /"\/api\/me\/blocks"/);
  assert.match(safety, /"\/api\/me\/reports"/);
  assert.match(read("features/connected/Account.tsx"), /<BlockedAccounts \/>/);
  const activity = read("features/connected/Activity.tsx");
  assert.match(activity, /\/activity\/\?tab=reports/);
  assert.match(activity, /<ReportReceipts \/>/);
  const discussion = read("features/connected/Discussion.tsx");
  assert.match(discussion, /comment\.author\.id === session\.account\.id && <DeleteComment/);
  assert.match(discussion, /method: "DELETE"/);
  assert.match(discussion, /Deleted by its author\./);
});
