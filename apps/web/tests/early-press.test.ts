import assert from "node:assert/strict";
import { test } from "node:test";
import { EARLY_PRESS_MS, pressedButton, type EarlyPress } from "../src/features/connected/early-press.ts";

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
  assert.equal(pressedButton(press(), [button("Add to bag", true)], 2_000, page), null, "switched off");
  assert.equal(pressedButton(press(), [button("Remove")], 2_000, page), null, "it says something else now");
  assert.equal(pressedButton(press({ name: "" }), [button("")], 2_000, page), null, "a button without a name");
});
