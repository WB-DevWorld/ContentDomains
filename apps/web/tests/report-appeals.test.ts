import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("a reviewed report receipt offers one request for another review and then shows its outcome (M-083)", () => {
  const safety = read("features/connected/SafetyLists.tsx");
  assert.match(safety, /\{receipt\.appeal \? <AppealOutcome appeal=\{receipt\.appeal\} \/> : receipt\.canAppeal && <AppealForm/);
  const appeals = read("features/connected/ReportAppeals.tsx");
  assert.ok(appeals.includes("Why should this be reviewed again?"));
  assert.match(appeals, /maxLength=\{APPEAL_MAX_LENGTH\}/);
  assert.match(appeals, /\/api\/me\/reports\/\$\{encodeURIComponent\(kind\)\}\/\$\{encodeURIComponent\(id\)\}\/appeal/);
});

test("staff see requests for another review under Moderation and record kept or changed with a note", () => {
  assert.match(read("features/connected/ModerationQueue.tsx"), /<StaffAppeals \/>/);
  const appeals = read("features/connected/ReportAppeals.tsx");
  assert.match(appeals, /"\/api\/admin\/report-appeals"/);
  assert.match(appeals, /body: \{ outcome, note: note\.trim\(\) \}/);
});
