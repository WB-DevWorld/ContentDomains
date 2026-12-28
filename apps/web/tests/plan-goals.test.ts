import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEAD_PLANS, PLAN_GOAL, planPoints, splitPlans } from "../src/features/connected/plan-goals.ts";

const ORDER = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"] as const;
type P = (typeof ORDER)[number];
const page = readFileSync(new URL("../src/features/connected/Membership.tsx", import.meta.url), "utf8");

test("three plans lead, and every plan stays on sale (M-203)", () => {
  const free = ORDER.filter(plan => plan !== "Free");
  assert.deepEqual(splitPlans<P>(free, "Free"), { first: ["Basic", "Pro", "Max"], others: ["Plus", "Ultra"] });
  for (const current of ORDER) {
    const choices = current === "Free" ? free : [...ORDER];
    const { first, others } = splitPlans<P>(choices, current);
    assert.deepEqual([...first, ...others].sort(), [...choices].sort(), `${current}: none is lost or shown twice`);
    for (const lead of LEAD_PLANS) assert.ok(first.includes(lead));
    if (current !== "Free") assert.ok(first.includes(current), `${current} members see their own plan at once`);
  }
  assert.deepEqual(splitPlans<P>(["Free", "Plus"], "Free"), { first: ["Free", "Plus"], others: [] });
  for (const plan of ORDER) assert.ok(PLAN_GOAL[plan]);
});

test("the lines under a goal come from the plan settings and never promise more (M-203)", () => {
  const plan = (name: P, allowances: Record<string, number>) => ({ plan: name, allowances });
  const data = {
    plans: [plan("Basic", { activeServices: 10, activeProducts: 1 }), plan("Pro", { activeServices: 0 }), plan("Max", { organizationSeats: 10, activeServices: 1500 })],
    features: [{ key: "privatePosts", label: "Private collections and posts", from: "Plus" as P }, { key: "bookingCapacity", label: "Several clients", from: "Pro" as P }, { key: "insightsAudience", label: "Viewers", from: null }],
    business: { currency: "GHS", promoteCreditMinor: { Pro: 3000, Max: 10050 } },
  };
  assert.deepEqual(planPoints<P>(ORDER, data, "Basic", false), ["10 active services", "1 active product"], "a feature that starts higher up is left out");
  assert.deepEqual(planPoints<P>(ORDER, data, "Pro", true), ["Several clients"], "nothing is said about a limit of 0 or a feature no plan has");
  assert.deepEqual(planPoints<P>(ORDER, data, "Max", true), ["10 team seats", "1,500 active services", "GHS 100.50 of Promote credit each month"]);
  assert.deepEqual(planPoints<P>(ORDER, data, "Max", false), ["1,500 active services", "GHS 100.50 of Promote credit each month"], "a personal account has no team to seat");
  assert.deepEqual(planPoints<P>(ORDER, { plans: [] }, "Ultra", true), []);
});

test("a chosen plan is never hidden, and the page suggests one of the three (M-203)", () => {
  assert.match(page, /if \(chosenBelow\) setOthersOpen\(true\)/);
  assert.match(page, /nextPlanUp\(PLAN_ORDER, leadsAbove\.length \? leadsAbove/);
  assert.match(page, /<summary>Other plans: /);
});
