import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { openingPlan } from "../src/features/connected/plan-default.ts";

const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");
const ORDER = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"];

test("the membership page never opens on a downgrade (M-154)", () => {
  assert.equal(openingPlan(ORDER, ORDER.slice(1), "Free", null), "Basic");
  assert.equal(openingPlan(ORDER, ORDER, "Pro", null), "Max");
  assert.equal(openingPlan(ORDER, ORDER, "Ultra", null), "Ultra");
  assert.equal(openingPlan(ORDER, ["Free", "Basic", "Pro", "Ultra"], "Pro", null), "Ultra", "a plan that is not offered is skipped");
  assert.equal(openingPlan(ORDER, ["Free", "Basic"], "Pro", null), "Free", "nothing better is offered: the first choice");
  assert.equal(openingPlan(ORDER, [], "Pro", null), undefined);
});

test("a member whose renewal is due opens on the plan to renew, even after the account moved to Free", () => {
  assert.equal(openingPlan(ORDER, ORDER, "Pro", "Pro"), "Pro");
  assert.equal(openingPlan(ORDER, ORDER.slice(1), "Free", "Pro"), "Pro");
});

test("the wallet shows its rules and the acceptance before the only button that starts a top-up", () => {
  const wallet = read("Wallet.tsx");
  const gate = wallet.indexOf("asked === null ?"), rules = wallet.indexOf("data.rules.map"), accept = wallet.indexOf("checked={accepted}"), pay = wallet.indexOf('type="submit"');
  assert.ok(gate > 0 && gate < rules && rules < accept && accept < pay);
  assert.match(wallet, /disabled=\{busy \|\| !accepted\}/);
});

test("your own profile leads with your work, and the links to your other pages follow it", () => {
  const profile = read("ProfilePortfolio.tsx");
  assert.ok(profile.indexOf('className="ct-albums"') < profile.indexOf('className="mn-me-links ct-me-links"'));
  assert.ok(profile.indexOf("<ProfileEditor profile") < profile.indexOf('className="ct-portfolio-counts"'), "the editor opens beside its button");
});
