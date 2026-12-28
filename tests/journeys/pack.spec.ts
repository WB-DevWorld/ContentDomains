import { randomUUID } from 'node:crypto';
import { accountOf, db, expect, giveRole, test, unique } from './fixtures.ts';

// M-185: somebody of the shop starts from the menu, sends one order, goes on with the next, packs
// it, hands it over, and finds the list as it was left. Two people press for the same order once.
test('the shop packs and sends what members bought, one step after the other', async ({ open }) => {
  const buyer = unique('Ama Buyer');
  await (await open(buyer)).context().close();
  const account = await accountOf(buyer);
  const [send, pack] = [randomUUID(), randomUUID()];
  const order = (id: string, stage: string, method: string, area: string, title: string) => db.query(
    `INSERT INTO shop_orders(id,account_id,stage,method,country,area,lines,goods_total,currency,simulated,goods_paid_at,delivery_paid_at) VALUES($1,$2,$3,$4,'GH',$5,$6::jsonb,38,'GHS',true,now(),now())`,
    [id, account, stage, method, area, JSON.stringify([{ productId: 'sample-comb', title, quantity: 1, price: 38 }])]);
  await order(send, 'ready-to-dispatch', 'delivery', 'Osu', 'Amber detangling comb');
  await order(pack, 'pickup', 'pickup', 'Matlao desk', 'Silk bonnet');
  const name = (id: string) => 'Order ' + id.slice(0, 8).toUpperCase();

  const staff = unique('Sena Shop');
  const page = await open(staff);
  await giveRole(staff, 'shop');
  await page.reload();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('link', { name: 'Admin', exact: true }).click();
  await page.getByRole('link', { name: /Orders: to send/ }).click();
  await page.getByRole('link', { name: new RegExp(name(send)) }).click();
  await expect(page.getByRole('heading', { name: 'Pack it and send it' })).toBeVisible();
  // A colleague pressed first: this page says so and shows the order as it is.
  const colleague = await page.context().newPage();
  await colleague.goto(page.url());
  await colleague.getByRole('button', { name: 'It has left the shop' }).click();
  await expect(colleague.getByText(`Sent. ${buyer} was told that it is on its way.`)).toBeVisible();
  await page.getByRole('button', { name: 'It has left the shop' }).click();
  await expect(page.getByText(/Nothing was changed by this press/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Finished' })).toBeVisible();
  expect((await db.query("SELECT 1 FROM notifications WHERE account_id=$1 AND title='Your order is on its way'", [account])).rowCount).toBe(1);

  await page.goBack();
  await page.getByRole('link', { name: /To pack for pickup/ }).click();
  await page.getByRole('link', { name: new RegExp(name(pack)) }).click();
  await page.getByRole('button', { name: 'It is ready to collect' }).click();
  await expect(page.getByText(`Ready. ${buyer} was asked to come.`)).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'It was handed over' }).click();
  await expect(page.getByText('Handed over. The order is finished.')).toBeVisible();
  await expect(page.getByText(`Handed over, ${staff}`)).toBeVisible();
  await page.getByRole('link', { name: /Return to “To pack for pickup”/ }).click();
  await expect(page).toHaveURL(/show=prepare/);
});
