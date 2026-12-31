import assert from "node:assert/strict";
import { test } from "node:test";
import { EARLY_PRESS_MS, EARLY_PRESS_SCRIPT, pressedButton, type EarlyPress } from "../src/features/connected/early-press.ts";

const button = (text: string, disabled = false) => ({ textContent: text, disabled, getAttribute: () => null }) as unknown as HTMLButtonElement;
const page = "https://matlao.example/shop/product/?id=comb";
const press = (over: Partial<EarlyPress> = {}): EarlyPress => ({ button: null, name: "Add to bag", nth: 0, at: 1_000, page, ...over });

test("a press made before the scripts arrived finds its button, also after the page was drawn afresh", () => {
  const [first, second] = [button("Add to bag"), button(" Add  to bag ")];
  assert.equal(pressedButton(press({ button: second }), [first, second], 2_000, page), second);
  assert.equal(pressedButton(press({ button: button("Add to bag"), nth: 1 }), [first, second], 2_000, page), second);
});

test("an early press is dropped when it could surprise", () => {
  const add = button("Add to bag");
  assert.equal(pressedButton(press({ button: add }), [add], 1_001 + EARLY_PRESS_MS, page), null, "too long ago");
  assert.equal(pressedButton(press({ button: add }), [add], 2_000, "https://matlao.example/"), null, "another page");
  assert.equal(pressedButton(press(), [button("Remove")], 2_000, page), null, "it says something else now");
  assert.equal(pressedButton(press({ name: "" }), [button("")], 2_000, page), null, "a button without a name");
});

test("presses are kept in order; the same button again counts once, unless every press of it counts", () => {
  let note = (_: unknown) => {};
  const target = (text: string, each = false) => {
    const made = { type: "button", disabled: false, textContent: text, getAttribute: () => null, hasAttribute: () => each, closest: (what: string) => what === "button" ? made : null };
    return made;
  };
  const [more, add, compare] = [target("One more", true), target("Add to bag"), target("Compare")];
  const window: { matlaoEarly?: { presses: EarlyPress[] } } = {};
  const document = { addEventListener: (_: string, listener: typeof note) => { note = listener; }, removeEventListener() {}, querySelectorAll: () => [more, add, compare] };
  new Function("window", "document", "location", EARLY_PRESS_SCRIPT)(window, document, { href: page });
  const names = () => window.matlaoEarly!.presses.map(kept => kept.name);
  for (const pressed of [more, more, add, add, { closest: () => null }, compare]) note({ target: pressed });
  assert.deepEqual(names(), ["One more", "One more", "Add to bag", "Compare"], "a tap beside a button changes nothing");
  for (let i = 0; i < 40; i++) note({ target: more });
  assert.equal(names().length, 30);
  note({ target: { closest: (what: string) => what.includes("input") ? {} : null } });
  assert.deepEqual(names(), [], "another choice was made since");
});
