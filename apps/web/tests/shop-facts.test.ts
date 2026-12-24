import test from "node:test";
import assert from "node:assert/strict";
import { DEPENDS, conditionBadge, conditionOf, factGroups, factsFor, perUnit, wasPrice, type Fact } from "../src/features/connected/shop-facts.ts";
import { compareRows } from "../src/features/connected/shop-compare.ts";

// M-161: what a shopper must know before buying, as it holds for the version they chose.
const fact = (code: string, value: string | null, group?: string): Fact => ({ name: code, code, options: value === null ? [] : [value], ...(group ? { group } : {}) });
const shown = (facts: Fact[]) => facts.map(item => `${item.code}=${item.options.join()}`);

test("the chosen version's facts win; before a choice a fact that differs says so", () => {
  const big = { price: 200, facts: [fact("lift", "35 m"), fact("float", null), fact("outlet", "2 inch")] };
  const product = { price: 100, variable: true, attributes: [{ name: "Power", options: ["1 hp", "2 hp"] }, fact("lift", "20 m"), fact("float", "Yes"), fact("body", "Steel")], variations: [{ price: 100 }, big] };
  assert.deepEqual(shown(factsFor(product, big)), ["lift=35 m", "body=Steel", "outlet=2 inch"]);
  assert.deepEqual(shown(factsFor(product, product.variations[0])), ["lift=20 m", "float=Yes", "body=Steel"]);
  assert.deepEqual(shown(factsFor(product, null)), [`lift=${DEPENDS}`, `float=${DEPENDS}`, "body=Steel", `outlet=${DEPENDS}`]);
  // Two facts that share a name are both shown in Compare.
  assert.deepEqual(compareRows([{ attributes: [{ ...fact("net", "5 kg"), name: "Weight" }, { ...fact("gross", "9 kg"), name: "Weight" }] }]), [{ name: "Weight", values: ["5 kg; 9 kg"] }]);
  assert.deepEqual(compareRows([product]).map(row => row.values[0]), ["1 hp, 2 hp", DEPENDS, DEPENDS, "Steel", DEPENDS]);
});

test("versions that agree are not said to differ", () => {
  const every = { variable: true, variations: [{ facts: [fact("condition", "New"), fact("ram", "4 GB")] }, { facts: [fact("condition", "New"), fact("ram", "8 GB")] }] };
  assert.deepEqual(shown(factsFor(every, null)), ["condition=New", `ram=${DEPENDS}`]);
  assert.equal(conditionOf(factsFor(every, null)), null);
  // Said by one version only, or the same as the product says.
  assert.deepEqual(shown(factsFor({ variable: true, attributes: [fact("ram", "4 GB")], variations: [{ facts: [fact("ram", "4 GB")] }, {}] }, null)), ["ram=4 GB"]);
  assert.deepEqual(shown(factsFor({ variable: true, variations: [{ facts: [fact("ram", "4 GB")] }, {}] }, null)), [`ram=${DEPENDS}`]);
});

test("a product without the new fields shows nothing new", () => {
  for (const product of [{ price: 5 }, { price: 5, attributes: [{ name: "Colour", options: ["Black"] }] }, { price: 5, variable: true, variations: [{ price: 5 }] }]) {
    assert.deepEqual(factsFor(product, null), []);
    assert.deepEqual(factGroups([]), []);
    assert.equal(conditionOf([]), null);
    assert.equal(conditionBadge(product), "");
    assert.equal(perUnit(product), "");
    assert.equal(wasPrice(product), null);
  }
});

test("facts stand under their headings, and condition is not said twice", () => {
  const facts = [fact("volts", "230 V", "Electrical"), fact("condition", "Used"), fact("body", "Steel", "Material"), fact("power", "5 W", "Electrical"), fact("extra", "x")];
  assert.deepEqual(factGroups(facts, true).map(group => [group.name, group.facts.length]), [["Electrical", 2], ["Material", 1], ["Other", 1]]);
  assert.deepEqual(factGroups([fact("condition", "New")]).map(group => [group.name, shown(group.facts)]), [["", ["condition=New"]]]);
});

test("goods that are not new, or have a fault, say so beside the price", () => {
  const say = (condition: string | null, grade: string | null, faults: string | null) => conditionOf([fact("condition", condition), fact("condition_grade", grade), fact("known_faults", faults)]);
  assert.deepEqual(say("Used", "Light marks", "Cracked screen"), { label: "Used", grade: "Light marks", faults: "Cracked screen" });
  assert.deepEqual(say("Refurbished", null, "None found"), { label: "Refurbished", grade: "", faults: "None found" });
  assert.deepEqual(say("New", null, "Dented box"), { label: "New", grade: "", faults: "Dented box" });
  assert.deepEqual(say(null, null, "Loose hinge"), { label: "Known faults", grade: "", faults: "Loose hinge" });
  assert.equal(say("New", null, "None found"), null);
  assert.equal(say("New", null, null), null);
  assert.match(say(DEPENDS, DEPENDS, null)!.label, /depends on the version/);
  assert.equal(conditionBadge({ attributes: [fact("condition", "Open box")] }), "Open box");
  assert.equal(conditionBadge({ attributes: [fact("condition", "New"), fact("known_faults", "Cracked screen")] }), "Known faults");
  assert.equal(conditionBadge({ attributes: [fact("known_faults", "None found")] }), "");
  assert.equal(conditionBadge({ variations: [{ facts: [fact("known_faults", "Dent")] }, {}] }), "Some have known faults");
  assert.equal(conditionBadge({ attributes: [fact("condition", "New")], variations: [{}, { facts: [fact("condition", "Used")] }] }), "Not all new");
  assert.equal(conditionBadge({ variations: [{ facts: [fact("condition", "New")] }] }), "");
});

test("a unit and an earlier price are said only when they hold", () => {
  const cloth = { price: 20, unit: "yard", was: 25 };
  assert.equal(perUnit(cloth), " per yard");
  assert.equal(wasPrice(cloth), 25);
  assert.equal(wasPrice({ price: 20, was: 20 }), null);
  const mixed = { price: 5, variable: true, variations: [{ price: 5 }, { price: 25, unit: "pack of 6", was: 30 }] };
  assert.equal(perUnit(mixed), "");
  assert.equal(wasPrice(mixed), null);
  assert.equal(perUnit(mixed, mixed.variations[1]), " per pack of 6");
  assert.equal(wasPrice(mixed, mixed.variations[1]), 30);
  assert.equal(perUnit({ price: 5, variable: true, variations: [{ price: 5, unit: "yard" }, { price: 6, unit: "yard" }] }), " per yard");
});
