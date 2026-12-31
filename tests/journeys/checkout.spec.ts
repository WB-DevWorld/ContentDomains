import type { Page } from 'playwright/test';
import { accountOf, db, expect, settled, signIn, test, unique } from './fixtures.ts';

const COMB = 'sample-comb';
const choices = {
  options: [
    { code: 'delivery-same-day', kind: 'same-day', method: 'delivery', title: 'Same-day delivery', description: 'By courier in Accra.', price: 40 },
    { code: 'pickup', kind: 'pickup', method: 'pickup', title: 'Collect it', description: 'At our desk.', price: 0 },
  ], momo: false, goods: 38, lines: [{ productId: COMB, quantity: 1, amount: 38 }],
};
/**
 * A connected shop needs Medusa, which is not here. The bag, the products and the accounts are Matlao's own; only
 * the bag's seller, the delivery choices and the placed order are answered as such a shop's would be.
 */
async function connectedShop(page: Page) {
  await page.route('**/api/shop/bag', async route => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const bag = await response.json();
    await route.fulfill({ response, json: { ...bag, lines: bag.lines.map((line: object) => ({ ...line, seller: { group: 'cetech', label: 'CETECH' } })) } });
  });
  await page.route('**/api/shop/checkout-options?*', route => route.fulfill({ json: choices }));
  await page.route('**/api/shop/checkout', route => route.fulfill({ json: { id: '3f0c6a52-1111-4a4a-8a8a-000000000001', backend: 'medusa', stage: 'awaiting-payment', goodsPaymentUrl: null } }));
}
const address = (page: Page) => page.getByLabel(/^Street and house number/);
const phone = (page: Page) => page.getByLabel(/^Phone number for the courier/);
const step = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
const DELIVERY = 'How do you want to get it?';
async function typeAddress(page: Page, text: string) {
  await page.getByRole('radio', { name: /Same-day delivery/ }).check();
  await page.getByLabel(/^Area/).selectOption('Labone');
  await address(page).fill(text);
}

// EA-111 and EA-187: what is typed in checkout survives a refresh, for its member only.
test('a refresh in checkout keeps the typed address, and the next person on the phone finds nothing', async ({ page }) => {
  await connectedShop(page);
  const [ama, kofi] = [unique('Ama Buyer'), unique('Kofi Next')];
  // A visitor chooses first; the bag goes with them into the account.
  await page.goto('/shop/product/?id=' + COMB);
  // The bar at the bottom comes a moment after the page. A press in that very moment is find.spec.ts's subject.
  await settled(page);
  await page.getByRole('button', { name: /^Add to bag/ }).first().click();
  await expect(page.getByRole('link', { name: 'Bag, 1 item' }).first()).toBeVisible();
  await signIn(page, ama, '/shop/bag/');
  await expect(page.getByText(/you chose before signing in is in your bag/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recently viewed' })).toBeVisible();

  await page.getByRole('button', { name: 'Check out' }).click();
  await step(page, DELIVERY);
  await typeAddress(page, '12 Palm Street');
  await page.reload();
  await expect(address(page)).toHaveValue('12 Palm Street');
  await expect(page.getByRole('radio', { name: /Same-day delivery/ })).toBeChecked();
  await expect(page.getByLabel(/^Area/)).toHaveValue('Labone');

  // An address one step too far, with the phone missing: back to delivery, and typing the last digit does not move on.
  await page.goto('/shop/bag/?step=pay');
  await step(page, DELIVERY);
  await expect(address(page)).toHaveValue('12 Palm Street');
  await phone(page).pressSequentially('0241234567');
  await page.waitForTimeout(500);
  await step(page, DELIVERY);
  await page.getByLabel(/^WhatsApp number/).fill('0241234567');
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /Keep this number/ })).not.toBeChecked();
  await page.getByRole('checkbox', { name: /Keep this number/ }).check();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /Keep this number/ })).toBeChecked();
  await page.getByRole('button', { name: 'Continue' }).click();
  await step(page, 'Check and pay');
  await page.reload();
  await step(page, 'Check and pay');
  await expect(page.getByText(/12 Palm Street, Labone/)).toBeVisible();

  // Placed: the next order does not start from what was typed for this one.
  await page.getByRole('button', { name: /^(Pay now|Simulate payment)/ }).click();
  await page.waitForURL(/\/shop\/orders\//);
  await page.goto('/shop/bag/?step=delivery');
  await page.getByRole('radio', { name: /Same-day delivery/ }).check();
  await expect(address(page)).toHaveValue('');

  // The sign-in ends by itself: a guest sees no list of hers. She signs in again and has everything.
  await typeAddress(page, '7 Mango Close');
  await page.context().clearCookies();
  await page.goto('/shop/bag/');
  await expect(page.getByRole('link', { name: /^Sign in/ }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recently viewed' })).toHaveCount(0);
  await signIn(page, ama, '/shop/bag/?step=delivery');
  await expect(address(page)).toHaveValue('7 Mango Close');
  await page.goto('/shop/bag/');
  await expect(page.getByRole('heading', { name: 'Recently viewed' })).toBeVisible();

  // It ends again, and somebody else signs in on the same phone.
  await page.context().clearCookies();
  await signIn(page, kofi, '/shop/orders/');
  await db.query('INSERT INTO shop_bag_items(account_id,product_id,quantity) VALUES($1,$2,1)', [await accountOf(kofi), COMB]);
  await page.goto('/shop/bag/');
  await page.getByRole('button', { name: 'Check out' }).waitFor();
  await expect(page.getByRole('heading', { name: 'Recently viewed' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Check out' }).click();
  await page.getByRole('radio', { name: /Same-day delivery/ }).check();
  await expect(address(page)).toHaveValue('');
  await typeAddress(page, '3 Neem Road');

  // Signing out by hand leaves nothing typed on the phone.
  const kept = () => page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }));
  expect(await kept()).toContain('3 Neem Road');
  expect(await kept()).not.toMatch(/Palm Street|Mango Close/);
  await page.goto('/account/');
  await page.getByRole('button', { name: 'Sign out of Matlao' }).first().click();
  await page.waitForURL(url => url.pathname === '/');
  expect(await kept()).not.toContain('3 Neem Road');
});

// EA-187: a sign-in can end while no page is open. The next person can use the shop before the page has heard of it.
test('what the next person picks while the page still asks who they are stays with them', async ({ page }) => {
  const [ama, kofi] = [unique('Ama Before'), unique('Kofi Quick')];
  await signIn(page, ama, '/shop/product/?id=sample-wrap');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByRole('link', { name: 'In Compare' })).toBeVisible();
  await page.goto('about:blank');
  await page.context().clearCookies();

  let answer = () => {};
  const held = new Promise<void>(done => { answer = done; });
  await page.route('**/api/auth/me', async route => { await held; await route.continue(); });
  await page.goto('/shop/product/?id=' + COMB);
  // The page works from here on, but does not know yet who is there. Before that it keeps only the last press (early-press.ts).
  await page.waitForFunction(() => [...document.querySelectorAll('main button')].some(button => Object.keys(button).some(key => key.startsWith('__reactProps'))));
  await page.getByRole('button', { name: /^Add to bag/ }).first().click();
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  answer();
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bag, 1 item' }).first()).toBeVisible();
  await page.goto('/shop/compare/');
  await expect(page.getByRole('columnheader')).toHaveCount(2); // The first one names the rows.
  await signIn(page, kofi, '/shop/bag/');
  await expect(page.getByText(/you chose before signing in is in your bag/)).toBeVisible();
  const { rows } = await db.query('SELECT product_id, quantity FROM shop_bag_items WHERE account_id=ANY($1)', [[await accountOf(ama), await accountOf(kofi)]]);
  expect(rows).toEqual([{ product_id: COMB, quantity: 1 }]);
});

// EA-191: every press on a card under the product adds one, for a visitor and for a member.
test('a card under a product adds one with every press', async ({ page, open }) => {
  for (const visit of [page, await open(unique('Abena Buyer'))]) {
    await visit.goto('/shop/product/?id=' + COMB);
    await settled(visit);
    const card = visit.getByRole('region', { name: /^More in / }).getByRole('button', { name: /^Add .*Studio sectioning clips/ });
    for (const held of ['1 item', '2 items', '3 items']) {
      await card.click();
      await expect(visit.getByRole('link', { name: 'Bag, ' + held }).first()).toBeVisible();
    }
  }
});

// EA-192: the page cuts off what sticks out, so the page's own width no longer tells.
const cutOff = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.shp-shop :is(button, input, select, textarea, a)')]
  .filter(part => !part.closest('.shp-rail') && part.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map(part => part.outerHTML.slice(0, 80)));

// EA-190, EA-191 and EA-192: the real shop here takes simulated payments, so nothing stands in but the cut connection.
test('adding adds, pickup says what it costs, and an order whose answer was lost is found', async ({ page }) => {
  const who = unique('Esi Buyer');
  await signIn(page, who, '/shop/product/?id=' + COMB);
  await expect(page.getByRole('link', { name: 'Bag, 0 items' }).first()).toBeVisible();
  await settled(page);
  const account = await accountOf(who);
  // Another device put three in the bag after this page was opened.
  await db.query('INSERT INTO shop_bag_items(account_id,product_id,quantity) VALUES($1,$2,3)', [account, COMB]);
  await page.getByRole('button', { name: /^Add to bag/ }).first().click();
  await expect(page.getByRole('link', { name: 'Bag, 4 items' }).first()).toBeVisible();

  await page.goto('/shop/bag/?step=delivery');
  await page.getByLabel('Receive your order').selectOption('pickup');
  await expect(page.locator('dl', { hasText: 'Items (4)' })).toContainText('Total to pay');
  await expect(page.getByText('Quoted after')).toHaveCount(0);
  await expect(page.getByText(/By paying, you agree/).filter({ visible: true })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing sticks out of the phone').toBeLessThanOrEqual(0);
  expect(await cutOff(page), 'no control is cut off').toEqual([]);
  await page.getByRole('checkbox', { name: /I’ll collect at/ }).check();

  // Matlao places the order, but the phone hears neither that nor what the bag holds now.
  let offline = true;
  await page.route('**/api/shop/checkout', async route => { await route.fetch(); await route.abort('connectionreset'); });
  await page.route('**/api/shop/bag', route => offline ? route.abort('internetdisconnected') : route.continue());
  await page.getByRole('button', { name: 'Simulate payment' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Did your order go through?' })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByRole('link', { name: 'See your orders' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Simulate payment|Pay now|Place order/ })).toHaveCount(0);
  offline = false;
  await page.getByRole('button', { name: 'Check again' }).click();
  await page.waitForURL(/\/shop\/orders\//);
  await expect(page.getByText('Simulated payment recorded. No money moved.')).toBeVisible();
  expect((await db.query('SELECT id FROM shop_orders WHERE account_id=$1', [account])).rows).toHaveLength(1);
});
