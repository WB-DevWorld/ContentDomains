import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { menuGroups } from "../src/features/connected/menu-groups.ts";
import { pausedText, stopsOpenPayment } from "../src/features/connected/promote-plan.ts";
import { UNKNOWN, salesChanges, salesRows, sells, soldAt, withSale, type SalesCountries } from "../src/features/connected/sales.ts";

// M-235: what is sold where, in the staff page's words and in the menus.
const start: SalesCountries = { open: { plans: ["GH"], promotions: ["GH"], ads: ["GH"] }, unknown: { plans: true, promotions: true, ads: true } };
const names: Record<string, string> = { GH: "Ghana", NG: "Nigeria", KE: "Kenya", ZA: "South Africa", CI: "Côte d’Ivoire", TG: "Togo" };
const name = (code: string) => names[code] ?? code;

test("a switch changes one thing in one country, and the page says it before saving", () => {
  const next = withSale(withSale(start, "plans", "KE", true), "ads", UNKNOWN, false);
  assert.deepEqual([soldAt(next, "plans", "KE"), soldAt(next, "promotions", "KE"), soldAt(next, "ads", UNKNOWN), soldAt(next, "plans", "GH")], [true, false, false, true]);
  assert.deepEqual(salesChanges(start, next, salesRows([start, next], [], name), name), ["Kenya: plans on", "Country not known: sponsored pages off"]);
  const back = withSale(withSale(next, "plans", "KE", false), "ads", UNKNOWN, true);
  assert.deepEqual(back, start);
});

test("the four launch countries lead; any other with a rule or a sale is listed too", () => {
  assert.deepEqual(salesRows([start, withSale(start, "ads", "TG", true)], ["GH", "CI"], name), ["GH", "NG", "KE", "ZA", "CI", "TG"]);
});

test("menus offer only what is sold where the person is", () => {
  const links = (sales?: string[]) => Object.fromEntries(menuGroups({ plan: "Free", managed: false, sales }, true).flatMap(group => group.links).map(link => [link.href, link.label]));
  assert.deepEqual([links()["/plans/"], links()["/promote/"]], ["Upgrade", "Promote a post"]);
  assert.deepEqual([links([])["/plans/"], links([])["/promote/"]], ["Membership", undefined]);
  assert.equal(links(["ads"])["/promote/sponsor/"], "Sponsor a page");
  assert.equal(sells(null, "plans"), true);
  assert.equal(sells({ capabilities: { sales: ["ads"] } } as never, "plans"), false);
});

test("a closed country is said in the server's words, never as a pause", () => {
  assert.equal(pausedText({ reason: "Promotions aren’t sold in Kenya yet.", soldHere: false }, "Paused."), "Promotions aren’t sold in Kenya yet.");
  assert.equal(pausedText({ reason: "Promotions are paused by an admin." }, "Paused."), "Paused.");
  const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");
  assert.match(read("PromoteResults.tsx"), /const paused = stopsOpenPayment\(checkout\);/);
  assert.equal(stopsOpenPayment({ reason: "Promotions aren’t sold in Kenya yet.", soldHere: false }), false, "a payment already open can still be finished");
  assert.equal(stopsOpenPayment({ reason: "Promotions are paused by an admin.", soldHere: false }), true);
  for (const file of ["Membership.tsx", "Promote.tsx", "PromoteSeveral.tsx", "PromoteSponsor.tsx"]) assert.match(read(file), /checkout\.soldHere/, file);
});
