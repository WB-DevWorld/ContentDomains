import type { Page } from 'playwright/test';
import { accountOf, db, expect, signIn, test, unique } from './fixtures.ts';

const COMB = 'sample-comb';
const choices = {
  options: [
    { code: 'delivery-same-day', kind: 'same-day', method: 'delivery', title: 'Same-day delivery', description: 'By courier in Accra.', price: 40 },
    { code: 'delivery-station', kind: 'station', method: 'delivery', title: 'By bus', description: 'From an Accra station.', price: 30 },
    { code: 'pickup', kind: 'pickup', method: 'pickup', title: 'Collect it', description: 'At our desk.', price: 0 },
  ], momo: false, goods: 38, lines: [{ productId: COMB, quantity: 1, amount: 38 }],
};
/** As in checkout.spec.ts: the saved addresses, the bag and the accounts are real; the shop that prices and takes the order is a stand-in. Returns what was ordered. */
async function connectedShop(page: Page) {
  const ordered: Record<string, unknown>[] = [];
  await page.route('**/api/shop/bag', async route => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const bag = await response.json();
    await route.fulfill({ response, json: { ...bag, lines: bag.lines.map((line: object) => ({ ...line, seller: { group: 'cetech', label: 'CETECH' } })) } });
  });
  await page.route('**/api/shop/checkout-options?*', route => route.fulfill({ json: choices }));
  await page.route('**/api/shop/checkout', route => { ordered.push(route.request().postDataJSON()); return route.fulfill({ json: { id: '3f0c6a52-1111-4a4a-8a8a-000000000001', backend: 'medusa', stage: 'awaiting-payment', goodsPaymentUrl: null } }); });
  return ordered;
}
const step = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
const sameDay = (page: Page) => page.getByRole('radio', { name: /Same-day delivery/ });
const saved = (page: Page, name: string) => page.getByRole('radio', { name: new RegExp('^' + name) });
const fillBag = async (name: string) => db.query('INSERT INTO shop_bag_items(account_id,product_id,quantity) VALUES($1,$2,1) ON CONFLICT DO NOTHING', [await accountOf(name), COMB]);
async function write(page: Page, area: string, street: string) {
  await page.getByLabel(/^Area/).selectOption(area);
  await page.getByLabel(/^Street and house number/).fill(street);
  await page.getByLabel(/^Phone number for the courier/).fill('0241234567');
}
async function keep(page: Page, name: string, usual = false) {
  await page.getByRole('button', { name: /^Save this (address|station) for next time/ }).click();
  await page.getByLabel(/^Name for this address/).fill(name);
  if (usual) await page.getByRole('checkbox', { name: /This is my usual address/ }).check();
  await page.getByLabel(/^Name for this address/).press('Enter');
}

// M-243: several saved addresses, and none chosen by mistake.
test('a member keeps Home and Work, is asked which one, and orders to the one they chose', async ({ page }) => {
  const ordered = await connectedShop(page);
  const ama = unique('Ama Places');
  await signIn(page, ama, '/shop/orders/');
  await expect(page.getByRole('heading', { name: 'Your saved addresses' })).toHaveCount(0);
  await fillBag(ama);
  await page.goto('/shop/bag/?step=delivery');
  await sameDay(page).check();
  await write(page, 'Labone', '12 Palm Street');
  await keep(page, 'Home');
  await expect(saved(page, 'Home')).toBeChecked();
  await page.getByRole('radio', { name: 'Another address' }).check();
  await expect(page.getByLabel(/^Street and house number/)).toHaveValue('');
  await write(page, 'Madina', '3 Neem Road');
  await keep(page, 'home');
  await expect(page.getByText('You already have an address called “Home”. Choose another name.')).toBeVisible();
  await page.getByLabel(/^Name for this address/).fill('Work');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(saved(page, 'Work')).toBeChecked();
  await page.screenshot({ path: test.info().outputPath('picker.png'), fullPage: true });

  // A refresh keeps the choice; paying names the address and shows it in full.
  await page.reload();
  await expect(saved(page, 'Work')).toBeChecked();
  await page.getByRole('button', { name: 'Continue' }).click();
  await step(page, 'Check and pay');
  await expect(page.getByLabel('Delivery', { exact: true })).toContainText(/Delivering to: Work\s*3 Neem Road, Madina/);
  await page.screenshot({ path: test.info().outputPath('pay.png'), fullPage: true });
  await page.getByRole('button', { name: /^(Pay now|Simulate payment)/ }).click();
  await page.waitForURL(/\/shop\/orders\//);
  const { rows: [work] } = await db.query("SELECT id FROM shop_places WHERE account_id=$1 AND name='Work'", [await accountOf(ama)]);
  expect(ordered).toHaveLength(1);
  expect(ordered[0]).toMatchObject({ area: 'Madina', address: '3 Neem Road', savedPlace: work.id });

  // The next order: neither is filled in, and it does not go on without an answer.
  await page.goto('/shop/bag/?step=delivery');
  await sameDay(page).check();
  await expect(saved(page, 'Home')).not.toBeChecked();
  await expect(saved(page, 'Work')).not.toBeChecked();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Choose where it should go.')).toBeVisible();
  await expect(saved(page, 'Home')).toBeFocused();

  // A bus station is a list of its own.
  await page.getByRole('radio', { name: /By bus/ }).check();
  await expect(saved(page, 'Home')).toHaveCount(0);
  await page.getByLabel(/^Town it’s going to/).fill('Tamale');
  await page.getByLabel(/^Accra bus station/).fill('VIP, Circle');
  await page.getByLabel(/^Phone number for the station/).fill('0201234567');
  await keep(page, 'Mum');
  await expect(saved(page, 'Mum')).toBeChecked();
  await sameDay(page).check();
  await expect(saved(page, 'Mum')).toHaveCount(0);

  // Home becomes the usual one: filled in next time, and named.
  await saved(page, 'Home').check();
  await page.getByRole('button', { name: 'Change or remove “Home”' }).click();
  await page.getByRole('checkbox', { name: /This is my usual address/ }).check();
  await page.getByLabel(/^Street and house number/).fill('14 Palm Street');
  // Going on without saving would send the goods to the old address, so it waits.
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Save or cancel your changes to this address first.')).toBeVisible();
  await step(page, 'How do you want to get it?');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('button', { name: 'Change or remove “Home”' })).toBeFocused();
  await page.evaluate(() => sessionStorage.clear());
  await page.goto('/shop/bag/?step=delivery');
  await sameDay(page).check();
  await expect(saved(page, 'Home')).toBeChecked();
  await expect(page.getByText('14 Palm Street, Labone')).toBeVisible();

  // Removed without an order, from the orders page.
  await page.goto('/shop/orders/');
  await page.getByRole('button', { name: 'Change or remove Work' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.screenshot({ path: test.info().outputPath('orders.png'), fullPage: true });
  await page.getByRole('button', { name: 'Yes, remove it' }).click();
  await expect(page.getByRole('button', { name: 'Change or remove Work' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Change or remove Home' })).toBeVisible();
});

test('an area the shop left cannot be picked, and the next person on the phone sees no address', async ({ page }) => {
  await connectedShop(page);
  const [ama, kofi] = [unique('Ama Left'), unique('Kofi After')];
  await signIn(page, ama, '/shop/orders/');
  await db.query("INSERT INTO shop_places(id,account_id,kind,name,area,address,phone,usual) VALUES(gen_random_uuid(),$1,'address','Old flat','Nowhere','5 Gone Lane','+233241234567',true)", [await accountOf(ama)]);
  await fillBag(ama);
  await page.goto('/shop/bag/?step=delivery');
  await sameDay(page).check();
  await expect(saved(page, 'Old flat')).toBeDisabled();
  await expect(page.getByText('We don’t deliver to Nowhere any more.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('radio', { name: 'Another address' })).toBeFocused();

  await page.goto('/account/');
  await page.getByRole('button', { name: 'Sign out of Matlao' }).first().click();
  await page.waitForURL(url => url.pathname === '/');
  await signIn(page, kofi, '/shop/orders/');
  await fillBag(kofi);
  await page.goto('/shop/bag/?step=delivery');
  await sameDay(page).check();
  await expect(page.getByLabel(/^Street and house number/)).toHaveValue('');
  await expect(page.getByText(/Old flat|Gone Lane/)).toHaveCount(0);
});

test('an address removed on another device while paying is asked for again, and the last order does not fill it in', async ({ page }) => {
  const ordered = await connectedShop(page);
  const ama = unique('Ama Removed');
  await signIn(page, ama, '/shop/orders/');
  const account = await accountOf(ama);
  await db.query(`INSERT INTO shop_orders(id,account_id,stage,method,country,area,lines,goods_total,currency,simulated,backend,store,payment_method,delivery_address,contact_phone,delivery_option,delivery_option_name,created_at)
    VALUES(gen_random_uuid(),$1,'dispatched','delivery','GH','Madina',$2::jsonb,38,'GHS',true,'medusa','cetech','paystack','9 Old Street','+233241234567','delivery-same-day','Same-day delivery',now()-interval '9 days')`,
    [account, JSON.stringify([{ productId: COMB, title: 'Amber detangling comb', quantity: 1, unitPrice: 38 }])]);
  for (const usual of [true, false]) {
    await db.query("INSERT INTO shop_places(id,account_id,kind,name,area,address,phone,usual) VALUES(gen_random_uuid(),$1,'address','Home','Labone','12 Palm Street','+233241234567',$2)", [account, usual]);
    await fillBag(ama);
    await page.evaluate(() => sessionStorage.clear());
    await page.goto('/shop/bag/?step=delivery');
    await sameDay(page).check();
    if (!usual) {
      // Typed first and then left for Home: that must not come back either.
      await page.getByRole('radio', { name: 'Another address' }).check();
      await write(page, 'Madina', '3 Neem Road');
      await saved(page, 'Home').check();
    }
    await expect(saved(page, 'Home')).toBeChecked();
    await page.getByRole('button', { name: 'Continue' }).click();
    await step(page, 'Check and pay');
    await expect(page.getByLabel('Delivery', { exact: true })).toContainText('Delivering to: Home');
    await db.query('DELETE FROM shop_places WHERE account_id=$1', [account]);
    await page.reload();
    await step(page, 'How do you want to get it?');
    await expect(page.getByText('The saved address for this order was removed. Say where it should go.')).toBeVisible();
    await expect(page.getByLabel(/^Street and house number/)).toHaveValue('');
  }
  expect(ordered).toHaveLength(0);

  // An address being typed is not replaced by a usual one that another device saves meanwhile.
  await page.evaluate(() => sessionStorage.clear());
  await page.goto('/shop/bag/?step=delivery');
  await sameDay(page).check();
  await write(page, 'Madina', '3 Neem Road');
  await db.query("INSERT INTO shop_places(id,account_id,kind,name,area,address,phone,usual) VALUES(gen_random_uuid(),$1,'address','Home','Labone','12 Palm Street','+233241234567',true)", [account]);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Another address' })).toBeChecked();
  await expect(page.getByLabel(/^Street and house number/)).toHaveValue('3 Neem Road');
});
