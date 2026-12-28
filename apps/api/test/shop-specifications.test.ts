import test from 'node:test';
import assert from 'node:assert/strict';
import { productFromMedusa, specifications, withOwnFacts } from '../dist/shop/medusa.js';
import { forShelf } from '../dist/shop/shop.service.js';

// M-161: what the PIM knows about a product reaches Matlao: specifications, the facts of each
// version, condition, unit and a sale's earlier price. All values here are made up.
const store = { key: 'cetech', label: 'CETECH', mode: 'sell' as const };
const id = (kind: string, n: number) => `${kind}_${String(n).padStart(26, '0').replace(/^0/, 'A')}`;
const spec = (code: string, name: string, value: unknown, extra: object = {}) => ({ code, name, value, unit: null, group: null, group_order: null, ...extra });
const variant = (n: number, amount: number, over: object = {}) => ({ id: id('variant', n), manage_inventory: true, inventory_quantity: 5, calculated_price: { calculated_amount: amount, currency_code: 'ghs' }, ...over });
const show = (over: object): any => productFromMedusa({ id: id('prod', 1), title: 'Kettle', status: 'published', metadata: { company: 'cb' }, variants: [variant(1, 100)], ...over } as any, store);
const withSpecs = (rows: unknown, over: object = {}) => show({ metadata: { company: 'cb', cetech_specifications: rows }, ...over });

test('specifications are read in their groups, with units, and nothing is shown for a product without any', () => {
  const product = withSpecs([
    spec('material', 'Material', 'Steel', { group: 'Material', group_order: 20 }),
    spec('mains_voltage', 'Mains voltage', '220 to 240 volts', { group: 'Electrical', group_order: 10 }),
    spec('power', 'Power', '1500', { unit: 'W', group: 'Electrical', group_order: 10 }),
    spec('fill', 'Filled', '95', { unit: '%' }),
    spec('cordless', 'Cordless', false),
  ]);
  assert.deepEqual(product.attributes.map((a: any) => [a.code, a.options[0], a.group]), [
    ['mains_voltage', '220 to 240 volts', 'Electrical'], ['power', '1500 W', 'Electrical'], ['material', 'Steel', 'Material'], ['fill', '95%', undefined], ['cordless', 'No', undefined]]);
  const plain = show({});
  assert.deepEqual(plain.attributes, []);
  assert.equal('unit' in plain || 'was' in plain, false);
});

test('rows that cannot be read are left out, never guessed, and words arrive without tags', () => {
  for (const wrong of [null, 'text', {}, 5]) assert.deepEqual(withSpecs(wrong).attributes, []);
  const product = withSpecs([null, 'x', 7, [], { code: 'a' }, spec('', 'No code', '1'), spec('b', '', '1'), spec('c', 'Empty', '  '), spec('d', 'Missing', null), spec('e', 'A list', ['1']), spec('f', 'Odd', { a: 1 }),
    spec('g', 'Good', '<p>Oil &amp; water</p>'), spec('g', 'Again', 'twice')]);
  assert.deepEqual(product.attributes, [{ name: 'Good', options: ['Oil & water'], code: 'g' }]);
  assert.equal(specifications({ cetech_specifications: Array.from({ length: 500 }, (_, i) => spec('c' + i, 'Name ' + i, 'v')) }).length, 80);
});

test('a version carries only what differs; a null means that the detail does not apply to it', () => {
  const product = show({
    metadata: { company: 'cb', cetech_specifications: [spec('lift', 'Lift', '20', { unit: 'm' }), spec('float', 'Float switch', 'Yes'), spec('material', 'Material', 'Steel')] },
    options: [{ id: 'o', title: 'Power', values: [{ value: '1 hp' }, { value: '2 hp' }] }],
    variants: [variant(1, 100, { options: [{ value: '1 hp', option_id: 'o' }], metadata: { cetech_specifications: [] } }),
      variant(2, 200, { options: [{ value: '2 hp', option_id: 'o' }], metadata: { cetech_specifications: [spec('lift', 'Lift', '35', { unit: 'm' }), spec('float', 'Float switch', null), spec('outlet', 'Outlet', '2 inch')] } })],
  });
  assert.equal('facts' in product.variations[0], false);
  assert.deepEqual(withOwnFacts(product.attributes, product.variations[1].facts).map((a: any) => [a.name, a.options.join()]),
    [['Power', '1 hp,2 hp'], ['Lift', '35 m'], ['Material', 'Steel'], ['Outlet', '2 inch']]);
});

test('a product with one version says its size, and its own facts are already joined in', () => {
  const only = (options: object[], own: unknown[] = []) => show({ metadata: { company: 'cb', cetech_specifications: [spec('colour', 'Colour', 'Black'), spec('lace', 'Lace', 'Yes')] },
    options: [{ id: 'o', title: 'Length', values: [{ value: '20 inch' }] }], variants: [variant(1, 100, { options, metadata: { cetech_specifications: own } })] });
  const wig = only([{ value: '20 inch', option_id: 'o' }], [spec('lace', 'Lace', null)]);
  assert.equal(wig.variable, undefined);
  assert.deepEqual(wig.attributes.map((a: any) => [a.name, a.options[0]]), [['Length', '20 inch'], ['Colour', 'Black']]);
  // Medusa's own stand-in for "no choices" is not a fact, and a stated fact is not said twice.
  assert.deepEqual(only([{ value: 'Default option value', option: { title: 'Default option' } }]).attributes.map((a: any) => a.name), ['Colour', 'Lace']);
  assert.deepEqual(only([{ value: 'Black', option: { title: 'colour' } }]).attributes.map((a: any) => a.name), ['Colour', 'Lace']);
});

test('every shade can be chosen, so the "From" price is one that can be paid', () => {
  const shades = Array.from({ length: 60 }, (_, i) => `Shade ${i + 1}`);
  const paint = show({ options: [{ id: 'o', title: 'Shade', values: shades.map((value) => ({ value })) }], variants: shades.map((value, i) => variant(i + 1, i < 40 ? 100 : 50, { options: [{ value, option_id: 'o' }] })) });
  assert.equal(paint.variationAttributes[0].options.length, 60);
  assert.equal(paint.price, 50);
  assert.ok(paint.variations.every((v: any) => paint.variationAttributes[0].options.includes(v.attributes.Shade)));
});

test('the unit is named only when it is not one piece, and an earlier price only when Medusa says it is a sale', () => {
  const one = (over: object) => show({ variants: [variant(1, 80, over)] });
  for (const word of ['Nos', 'Unit', 'each', 'Piece', 'Pcs', '', null, 5]) assert.equal(one({ metadata: { cetech_unit: word } }).unit, undefined, String(word));
  assert.equal(one({ metadata: { cetech_unit: 'Yard' } }).unit, 'yard');
  assert.equal(one({ metadata: { cetech_unit: 'Nos', cetech_units_in_pack: 6 } }).unit, 'pack of 6');
  const priced = (original: unknown, type?: string | null) => one({ calculated_price: { calculated_amount: 80, original_amount: original, currency_code: 'ghs', ...(type === undefined ? {} : { calculated_price: { price_list_type: type } }) } });
  assert.equal(priced(100, 'sale').was, 100);
  assert.equal(priced(100, 'sale').price, 80);
  for (const [original, type] of [[100, 'override'], [100, null], [100, undefined], [80, 'sale'], [60, 'sale'], [null, 'sale'], ['x', 'sale']] as const) assert.equal(priced(original, type).was, undefined, `${original} ${type}`);
});

test('a list is sent without specifications, but never hides that goods are not new', () => {
  const rows = (condition: string) => [spec('condition', 'Condition', condition), spec('known_faults', 'Faults and repairs', 'Cracked screen'), spec('ram', 'Memory', '4', { unit: 'GB' })];
  assert.deepEqual(forShelf(withSpecs(rows('Used'))).attributes.map((a) => a.options[0]), ['Used', 'Cracked screen']);
  assert.deepEqual(forShelf(withSpecs(rows('New'))).attributes.map((a) => a.options[0]), ['Cracked screen'], 'new goods with a fault');
  for (const none of ['None found', 'none', 'No known faults.']) assert.deepEqual(forShelf(withSpecs([spec('condition', 'Condition', 'New'), spec('known_faults', 'Faults', none)])).attributes, [], none);
  const mixed = withSpecs(rows('New'), { options: [{ id: 'o', title: 'Grade', values: [{ value: 'A' }, { value: 'B' }] }], variants: [
    variant(1, 100, { options: [{ value: 'A', option_id: 'o' }], metadata: { cetech_specifications: [spec('ram', 'Memory', '8', { unit: 'GB' })] } }),
    variant(2, 90, { options: [{ value: 'B', option_id: 'o' }], metadata: { cetech_specifications: [spec('condition', 'Condition', 'Used')] } })] });
  const shelf = forShelf(mixed);
  assert.deepEqual(shelf.attributes.map((a) => a.name), ['Grade', 'Faults and repairs']);
  assert.deepEqual(shelf.variations!.map((v) => v.facts?.map((f) => f.options[0])), [undefined, ['Used']]);
  assert.equal(mixed.attributes.length, 4, 'the kept product is not changed');
});

test('a version\'s row that cannot be read never lets the product\'s value stand for it', () => {
  const product = [spec('lift', 'Lift', '20', { unit: 'm' }), spec('condition', 'Condition', 'Used')];
  for (const bad of [{ code: 'lift', value: null }, spec('lift', 'Lift', {}), spec('lift', 'Lift', ''), spec('lift', '', '35')]) {
    const only = withSpecs(product, { variants: [variant(1, 100, { metadata: { cetech_specifications: [bad, spec('condition', 'Condition', null)] } })] });
    assert.deepEqual(only.attributes.map((a: any) => a.options[0]), ['Used'], JSON.stringify(bad));
  }
});

test('odd choices from the store do not take the product, or the shop, down', () => {
  for (const options of [[null], {}, 'x', null]) assert.equal(show({ variants: [variant(1, 100, { options })] }).price, 100);
});

test('a version whose condition cannot be read is never called new on the word of its product', () => {
  const say = (product: unknown[], own: unknown[]) => withSpecs(product, { variants: [variant(1, 100, { metadata: { cetech_specifications: own } })] });
  const sound = [spec('condition', 'Condition', 'New'), spec('known_faults', 'Faults', 'None found')];
  const said = (p: any) => p.attributes.map((a: any) => a.options[0]);
  assert.deepEqual(said(say(sound, [spec('condition', 'Condition', null), spec('known_faults', 'Faults', ['Dent'])])), []);
  // The value is what matters to a buyer, so it counts without its name.
  assert.deepEqual(said(forShelf(say(sound, [{ code: 'condition', value: 'Used' }, { code: 'known_faults', value: 'Cracked screen' }]))), ['Used', 'Cracked screen']);
  assert.deepEqual(said(say([spec('known_faults', 'Faults', 'Dent')], [spec('known_faults', 'Faults', null)])), ['Dent']);
  const many = Array.from({ length: 90 }, (_, i) => spec('c' + i, 'Name ' + i, 'v'));
  assert.deepEqual(said(forShelf(withSpecs([...many, spec('condition', 'Condition', 'Used')]))), ['Used']);
});
