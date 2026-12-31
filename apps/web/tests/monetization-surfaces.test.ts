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
  assert.match(page, /export function intervalSaving/);
  // To the nearest percent: 20% off must not read 19% because of how computers divide (M-222).
  assert.match(page, /Math\.round\(\(1 - prices\[interval\] \/ monthly\) \* 100\)/);
  assert.match(page, /Save \{intervalSaving\(item\.prices, interval\)\}%/);
  assert.match(read("api.ts"), /\[502, 503, 504\]\.includes\(response\.status\)\) throw new ApiError\("Matlao is updating\. Please try again in a moment\."/);
  assert.match(read("ExploreGrid.tsx"), /count=\{count \+ placedSponsored\}/);
});
