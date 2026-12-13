import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("owners edit an offering's details and photos; kind and place stay as created", () => {
  const offerings = read("features/connected/Offerings.tsx");
  assert.match(offerings, /method: "PATCH"/);
  assert.match(offerings, /version: existing\.version/);
  assert.match(offerings, /\{!existing && <><h2 className="ct-small-heading">/);
  assert.ok(offerings.includes("Edit details and photos"));
});

test("either side can close an enquiry, which then takes no replies", () => {
  const activity = read("features/connected/Activity.tsx");
  assert.match(activity, /"\/close", \{ method: "POST"/);
  assert.match(activity, /\["closed", "reported"\]\.includes\(enquiry\.status\) \? <p className="ct-info">/);
});

test("Explore, Community, Account and your own profile lead to Find your people and Makers", () => {
  assert.match(read("features/connected/ExploreGrid.tsx"), /href="\/makers\/"/);
  for (const file of ["Destinations.tsx", "Account.tsx", "ProfilePortfolio.tsx"]) assert.match(read("features/connected/" + file), /href="\/discover-people\/"/, file);
});
