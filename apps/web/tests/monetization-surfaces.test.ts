import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");

test("plan-limit errors offer a quiet See plans link (M-095)", async () => {
  const hint = read("plan-hint.tsx");
  for (const message of ["Plus or above is required for this setting.", "Your plan allows 3 active products. Archive one or choose a larger plan in Membership.", "This account has reached its storage allowance. Remove files you no longer need or choose a larger plan in Membership.", "Featured members is part of the Max and Ultra plans.", "Your active service attachment allowance is full."]) {
    const pattern = new RegExp(/const PLAN_LIMIT = \/(.*)\/;/.exec(hint)![1]);
    assert.ok(pattern.test(message), message);
  }
  assert.match(read("Shell.tsx"), /isPlanLimit\(text\) && <Link className="ct-button" href="\/plans\/">See plans<\/Link>/);
  for (const file of ["Studio.tsx", "Library.tsx", "CollectionPrivacy.tsx", "Featured.tsx"]) assert.match(read(file), /<PlanHint message=/, file);
});

test("plans page compares every plan, with unlocks read from the server (M-095)", () => {
  const page = read("Membership.tsx");
  assert.match(page, /<h2 id="mb-compare-title">Compare plans<\/h2>/);
  assert.match(page, /data\.features \?\? \[\]/);
});

test("library shows storage against the plan, own profile links membership and Promote, saved posts suggest shop items", () => {
  assert.match(read("Library.tsx"), /"\/api\/media\/usage"/);
  assert.match(read("Library.tsx"), /Get more space/);
  const profile = read("ProfilePortfolio.tsx");
  assert.match(profile, /href="\/plans\/"/);
  assert.match(profile, /href="\/promote\/"/);
  assert.match(read("Saved.tsx"), /<FeedShopRail context=/);
});

test("plans show the saving of a longer interval, and the API gap reads as an update (M-098)", async () => {
  const page = read("Membership.tsx");
  // 20% off must not read 19% because of how computers divide (M-222).
  const { intervalSaving } = await import("../src/features/connected/plan-default.ts");
  for (const monthly of [40, 80, 150, 300, 600]) {
    const prices = { monthly, quarterly: monthly * 2.7, annual: monthly * 9.6 };
    assert.deepEqual([intervalSaving(prices, "monthly"), intervalSaving(prices, "quarterly"), intervalSaving(prices, "annual")], [0, 10, 20]);
  }
  assert.match(page, /Save \{intervalSaving\(item\.prices, interval\)\}%/);
  assert.match(read("api.ts"), /\[502, 503, 504\]\.includes\(response\.status\)\) throw new ApiError\("Matlao is updating\. Please try again in a moment\."/);
  assert.match(read("ExploreGrid.tsx"), /count=\{count \+ placedSponsored\}/);
});
