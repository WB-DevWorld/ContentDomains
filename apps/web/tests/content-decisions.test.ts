import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (name: string) => readFileSync(new URL("../src/features/connected/" + name, import.meta.url), "utf8");

test("a member sees decisions about their content and can ask once for another look (M-146)", () => {
  assert.match(read("Activity.tsx"), /tab === "reports" \? <><ContentDecisions \/><ReportReceipts \/><\/>/);
  const source = read("ContentDecisions.tsx");
  assert.match(source, /id="decisions"/, "the notice links to #decisions");
  assert.match(source, /item\.canAsk && <ReviewRequestForm path=\{`\/api\/me\/content-decisions\//);
});

test("staff answer from Moderation, and the admin home sends them there", () => {
  assert.match(read("ModerationQueue.tsx"), /<StaffContentReviews \/>/);
  assert.match(read("AdminHome.tsx"), /href: "\/moderation\/", label: "Requests for another review"/);
});

test("staff are told whether a visitor's answer was emailed", () => {
  const source = read("AdminContact.tsx");
  assert.match(source, /Matlao emails it to the visitor/);
  assert.match(source, /could not be emailed after five tries/);
});
