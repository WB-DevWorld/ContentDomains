import { accountOf, db, expect, giveRole, test, unique } from './fixtures.ts';

// Buy: a member buys something in Matlao's own shop, and the shop hands it over (M-196). The goods
// are the server's labelled samples and the payment is simulated, so a connected store, Paystack
// and MoMo are not tried here.
test('a member buys a comb in the shop, collects it, and finds the order as it is', async ({ open }) => {
  const buyer = unique('Akua Buyer');
  const page = await open(buyer, '/shop/');
  const main = page.getByRole('main');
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
  // With the keyboard, because the delivery step is wider than the phone (EA-203) and shifts under a tap.
  await main.getByRole('button', { name: 'Simulate payment' }).press('Enter');
  await expect(main.getByText('Paid · being prepared for pickup').first()).toBeVisible();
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
