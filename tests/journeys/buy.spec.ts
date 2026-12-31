import { accountOf, db, expect, giveRole, test, unique } from './fixtures.ts';

// Buy: a member buys something in Matlao's own shop, and the shop hands it over (M-196). The goods
// are the server's labelled samples and the payment is simulated, so a connected store, Paystack
// and MoMo are not tried here.
test('a member buys a comb in the shop, collects it, and finds the order as it is', async ({ open }) => {
  const buyer = unique('Akua Buyer');
  const page = await open(buyer, '/shop/');
  // The test browser refuses notifications, so its own answers are stand-ins (as in the ask journey).
  await page.addInitScript(() => {
    // Safari on an iPhone has neither of these in a tab; the page then offers the Home Screen instead.
    (window as any).Notification ??= class {}; (window as any).PushManager ??= class {};
    Object.defineProperty(Notification, 'permission', { get: () => 'default' });
    Object.defineProperty(navigator, 'serviceWorker', { value: Object.assign(new EventTarget(), { getRegistration: async () => undefined, getRegistrations: async () => [], register: async () => { throw new Error('none'); }, ready: new Promise(() => {}) }) });
  });
  const main = page.getByRole('main'); const offer = page.getByRole('region', { name: 'Notifications' });
  await page.goto('/shop/orders/');
  await expect(main.getByRole('heading', { name: 'No orders yet' })).toBeVisible();
  await expect(offer).toHaveCount(0);
  await page.goto('/shop/');
  await main.getByRole('link', { name: /amber detangling comb/i }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Amber detangling comb' })).toBeVisible();
  await main.getByRole('button', { name: 'One more' }).click();
  await main.getByRole('button', { name: 'Add to bag' }).first().click();
  await expect.poll(async () => (await db.query('SELECT 1 FROM shop_bag_items WHERE account_id=$1 AND quantity=2', [await accountOf(buyer)])).rowCount).toBe(1);

  await page.goto('/shop/bag/');
  await expect(main.getByText('GHS 76').first()).toBeVisible();
  await main.getByRole('button', { name: 'Check out' }).click();
  await main.getByRole('combobox', { name: 'Receive your order' }).selectOption('pickup');
  await main.getByRole('checkbox').check();
  // A tap: the delivery step fits the phone since EA-192.
  await main.getByRole('button', { name: 'Simulate payment' }).click();
  await expect(main.getByText('Paid · being prepared for pickup').first()).toBeVisible();
  // Notifications are offered now that they are useful, and only once (EA-309).
  await expect(offer).toContainText('Want to know when your order moves on?');
  if (process.env.SHOTS) for (const width of [1280, 320]) { await page.setViewportSize({ width, height: 700 }); await page.screenshot({ path: `${process.env.SHOTS}/offer-${width}.png` }); }
  await offer.getByRole('button', { name: 'Not now' }).click();
  await expect(page.getByText('You can turn them on any time.')).toBeFocused();
  // One press, one order, and the bag is empty again.
  const { rows } = await db.query('SELECT id,goods_total FROM shop_orders WHERE account_id=$1', [await accountOf(buyer)]);
  expect(rows.map(row => Number(row.goods_total))).toEqual([76]);

  const staff = unique('Sena Counter');
  const desk = await open(staff);
  await giveRole(staff, 'shop');
  await desk.goto('/admin/shop/order/?id=' + rows[0].id);
  await desk.getByRole('button', { name: 'It is ready to collect' }).click();
  await expect(desk.getByText(`Ready. ${buyer} was asked to come.`)).toBeVisible();
  await desk.reload();
  await desk.getByRole('button', { name: 'It was handed over' }).click();
  await expect(desk.getByText('Handed over. The order is finished.')).toBeVisible();

  await page.goto('/shop/orders/');
  await expect(main.getByText('Collected', { exact: true }).first()).toBeVisible();
});

// EA-263: on a phone the column of names covered the first product and the second one was cut off.
test('two products stand whole beside each other in Compare on the smallest phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 642 });
  const names = ['Amber detangling comb', 'Sample braiding hair pack'];
  for (const [at, id] of ['sample-comb', 'sample-braid-pack'].entries()) {
    await page.goto(`/shop/product/?id=${id}`);
    await expect(page.getByRole('heading', { name: names[at], level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page.getByRole('link', { name: 'In Compare' })).toBeVisible();
  }
  await page.goto('/shop/compare/');
  const table = page.getByRole('table');
  const [first, second] = [(await table.getByRole('link', { name: names[0] }).boundingBox())!, (await table.getByRole('link', { name: names[1] }).boundingBox())!];
  expect(first.x, 'nothing stands before the first product').toBeLessThan(20);
  expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
  expect(second.x + second.width, 'the second ends on the screen').toBeLessThanOrEqual(320);
  expect(Math.abs(first.width - second.width), 'both are as wide').toBeLessThan(1);
  // A screen reader still hears the name of each line, which is no longer a column of its own.
  await expect(table.getByRole('row', { name: /^Price/ }).getByRole('rowheader', { name: 'Price' })).toHaveCount(1);
});
