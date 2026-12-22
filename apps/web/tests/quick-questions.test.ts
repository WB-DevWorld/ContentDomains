import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// M-134: quick questions are placed where the owner asked, stay out of the way, and never
// compete with a page's own reads.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const card = read("../src/features/connected/QuickQuestion.tsx");

test("each placement shows the card", () => {
  const placed: [string, string][] = [
    ["Membership.tsx", 'placement="plans"'], ["PromoteResults.tsx", 'placement="promote"'], ["Organizations.tsx", 'placement="business"'],
    ["PublicRankings.tsx", 'placement="rankings"'], ["Shop.tsx", 'placement="after_delivery"'], ["Post.tsx", "<PostQuickQuestion"],
  ];
  for (const [file, marker] of placed) assert.ok(read(`../src/features/connected/${file}`).includes(marker), `${file} shows a quick question`);
  assert.ok(read("../src/features/connected/Studio.tsx").includes("markJustPostedForQuestion(result.post.id)"));
  assert.match(card, /"after_post"/);
  assert.match(card, /"after_save"/);
});

test("the card is skippable, waits for an idle page and rests for a week and a visit", () => {
  assert.match(card, /Not now/);
  assert.match(card, /requestIdleCallback/);
  assert.match(card, /matlao\.quickq\.until/);
  assert.match(card, /sessionStorage, VISIT, "1"/);
  assert.match(card, /idle && !resting \? `\/api\/surveys\/next/);
  assert.match(card, /csrfToken: session\.csrfToken/);
});

test("Admin > Questions is listed for admins, and the results page exists", () => {
  assert.match(read("../src/features/connected/admin-sections.ts"), /href: "\/admin\/questions\/", label: "Questions", show: admin/);
  assert.match(read("../src/app/admin/questions/page.tsx"), /AdminQuestions/);
  assert.match(read("../src/app/questions/page.tsx"), /QuickQuestions/);
});
