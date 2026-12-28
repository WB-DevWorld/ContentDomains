import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { quantitySteps } from '../dist/shop/medusa.js';
import { priceFor } from '../dist/shop/shop.service.js';

// M-183: prices for several, as Medusa's store address sends them.
const row = (amount: number, min: number | null = null, max: number | null = null, more = {}) => ({ amount, currency_code: 'ghs', min_quantity: min, max_quantity: max, price_list_id: null, rules_count: 0, ...more });
const at = (today: number, prices: any[], sale = false) => quantitySteps({ calculated_price: { calculated_amount: today, calculated_price: { price_list_type: sale ? 'sale' : null } }, prices } as any, 'GHS');

test('steps cover every number, and after a last step that ends the price of one returns', () => {
  assert.deepEqual(at(20, [row(20), row(18, 6, 11), row(15, 12)]), [{ from: 1, to: 5, price: 20 }, { from: 6, to: 11, price: 18 }, { from: 12, to: null, price: 15 }]);
  assert.deepEqual(at(20, [row(18, 6, 11), row(20)]), [{ from: 1, to: 5, price: 20 }, { from: 6, to: 11, price: 18 }, { from: 12, to: null, price: 20 }]);
  assert.deepEqual(at(20, [row(20, 1, 5), row(18, 6, null)]), [{ from: 1, to: 5, price: 20 }, { from: 6, to: null, price: 18 }]);
});
test('prices for some customers, other currencies and price lists are not shown', () => {
  assert.deepEqual(at(20, [row(20), row(12, null, null, { rules_count: 1 }), row(11, null, null, { price_list_id: 'plist_1' }), row(2, 6, null, { currency_code: 'usd' })]), []);
});
test('during a sale the lower price holds, and steps that no longer matter go', () => {
  assert.deepEqual(at(17, [row(20), row(18, 6, 11), row(15, 12)], true), [{ from: 1, to: 11, price: 17 }, { from: 12, to: null, price: 15 }]);
  assert.deepEqual(at(10, [row(20), row(18, 6)], true), []);
});
test('nothing is shown when it could be wrong', () => {
  assert.deepEqual(at(20, []), []);
  assert.deepEqual(at(20, [row(20)]), []);
  assert.deepEqual(at(19, [row(20), row(18, 6)]), [], 'today’s price of one comes from somewhere else');
  assert.deepEqual(at(20, [row(18, 6)]), [], 'the price of one is unknown');
  assert.deepEqual(at(20, [row(20), row(18, 6, 12), row(15, 10, 20)]), [], 'steps that overlap');
  assert.deepEqual(at(20, [row(20), row(NaN, 6)]), []);
  assert.deepEqual(quantitySteps({ calculated_price: null } as any, 'GHS'), []);
});
test('nothing is shown when Medusa takes its price from somewhere else', () => {
  const from = (id: string, prices: any[], type: string | null = null, list: string | null = null) => quantitySteps({ calculated_price: { calculated_amount: 100, calculated_price: { id, price_list_id: list, price_list_type: type } }, prices } as any, 'GHS');
  const base = [row(100, null, null, { id: 'one' }), row(80, 10, null, { id: 'ten' })];
  assert.equal(from('one', base).length, 2);
  assert.deepEqual(from('region', [...base, row(100, null, null, { id: 'region', rules_count: 1 })]), [], 'a price for one region');
  assert.deepEqual(from('list', base, 'override', 'plist_1'), []);
  assert.deepEqual(from('list', [...base, row(70, 10, null, { price_list_id: 'plist_1' })], 'sale', 'plist_1'), [], 'the sale has its own steps');
  assert.deepEqual(from('one', [...base, row(60, 10, null, { price_list_id: 'plist_2' })]), [], 'a list with steps, for whom is not said');
  assert.deepEqual(from('one', [...base, row(90, 5, 12, { rules_count: 1 })]), [], 'a rule with steps');
  assert.equal(from('one', [...base, row(120, null, null, { price_list_id: 'plist_2' })]).length, 2);
  assert.deepEqual(from('one', [base[0], row(60, 10), row(55, 12, 19)]), [], 'after 19 Medusa goes back to 60');
  // M-184: found by the independent review of M-183.
  assert.deepEqual(from('one', [base[0], row(60, 10), row(80, 20)]), [], 'from 20 Medusa still charges the open 60');
  assert.deepEqual(from('list', [...base, row(90, null, null, { rules_count: 1 })], 'sale', 'plist_1'), [], 'a sale hides whose price it lowered');
  assert.deepEqual(quantitySteps({ calculated_price: { calculated_amount: 79, calculated_price: { id: 'few' } }, prices: [row(100), row(79, 1, 7, { id: 'few' }), row(93, null, null, { price_list_id: 'plist_1' })] } as any, 'GHS'), [], 'from 8 the list’s 93 beats 100');
  assert.deepEqual(from('one', [base[0], row(110, 10, null, { id: 'ten' })]), [], 'a step that costs more');
});
test('a line costs the price for its number', () => {
  const product: any = { price: 20, steps: at(20, [row(20), row(18, 6, 11), row(15, 12)]) };
  const item: any = { product, variation: null, price: 20 };
  assert.deepEqual([1, 6, 12].map((n) => priceFor(item, n)), [20, 18, 15]);
  assert.equal(priceFor({ ...item, price: 9, variation: { price: 9 } }, 12), 9, 'a version has its own steps, never its product’s');
});
