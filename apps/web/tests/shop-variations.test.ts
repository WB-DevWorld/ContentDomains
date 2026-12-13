import test from "node:test";
import assert from "node:assert/strict";
import { choiceReason, chosenVariation, feedShopGroup, initialChoice, optionState, postShopSuggestions, variationLabel } from "../src/features/connected/shop-helpers.ts";

// M-077: option pickers for WooCommerce variable products.
const attributes = [{ name: "Length", options: ["16 in", "20 in", "24 in"] }, { name: "Colour", options: ["1B", "27"] }];
const v = (id: string, length: string, colour: string, price: number, stock: number) => ({ id, attributes: { Length: length, Colour: colour }, price, stock, image: null, sku: null });
const variations = [
  v("woo-40-1", "16 in", "1B", 650, 3),
  v("woo-40-2", "20 in", "1B", 800, 2),
  v("woo-40-3", "16 in", "27", 500, 0),
  v("woo-40-4", "24 in", "27", 900, 1),
];

test("options that cannot be bought with the other choices are told apart", () => {
  assert.equal(optionState(variations, {}, "Length", "16 in"), "available");
  assert.equal(optionState(variations, { Colour: "27" }, "Length", "16 in"), "out", "sold out in that colour");
  assert.equal(optionState(variations, { Colour: "27" }, "Length", "20 in"), "none", "20 in is not sold in 27");
  assert.equal(optionState(variations, { Length: "24 in" }, "Colour", "1B"), "none");
  assert.equal(optionState(variations, { Length: "24 in" }, "Colour", "27"), "available");
  // Changing an option already chosen is judged against the others only.
  assert.equal(optionState(variations, { Length: "16 in", Colour: "1B" }, "Length", "20 in"), "available");
});

test("a full, in-stock combination is the only one that can be added, with a plain reason otherwise", () => {
  assert.equal(chosenVariation(attributes, variations, { Length: "20 in" }), null);
  assert.equal(choiceReason(attributes, variations, {}), "Choose a length and colour to add this to your bag.");
  assert.equal(choiceReason(attributes, variations, { Length: "20 in" }), "Choose a colour to add this to your bag.");
  assert.equal(choiceReason(attributes, variations, { Length: "20 in", Colour: "27" }), "This combination isn’t sold. Choose another option.");
  assert.equal(choiceReason(attributes, variations, { Length: "16 in", Colour: "27" }), "This combination is out of stock. Choose another option.");
  assert.equal(choiceReason(attributes, variations, { Length: "20 in", Colour: "1B" }), null);
  assert.equal(chosenVariation(attributes, variations, { Length: "20 in", Colour: "1B" })?.id, "woo-40-2");
  assert.equal(chosenVariation([], variations, {}), null);
  const three = [...attributes, { name: "Texture", options: ["Straight"] }];
  assert.equal(choiceReason(three, [], {}), "Choose a length, colour and texture to add this to your bag.");
});

test("a page opens on the variation in its address, otherwise single options are chosen", () => {
  assert.deepEqual(initialChoice(attributes, variations, "woo-40-4"), { Length: "24 in", Colour: "27" });
  assert.deepEqual(initialChoice(attributes, variations, "woo-40-99"), {});
  assert.deepEqual(initialChoice([{ name: "Cap size", options: ["Medium"] }, ...attributes], variations, null), { "Cap size": "Medium" });
  assert.equal(variationLabel(attributes, variations[1]), "Length: 20 in · Colour: 1B");
});

test("variable products still join the feed group and post suggestions by their total stock", () => {
  const wig = { id: "woo-40", title: "Body wave wig", description: "", category: "Wigs", price: 650, stock: 6, categories: ["Wigs"], variable: true };
  const others = [1, 2, 3, 4].map(n => ({ id: "woo-" + n, title: "Comb " + n, description: "", category: "Tools", price: 10, stock: 1 }));
  assert.equal(feedShopGroup([wig, ...others], []).length, 5);
  assert.deepEqual(postShopSuggestions([wig, ...others], { hashtags: ["wigs"] }).map(p => p.id), ["woo-40"]);
});
