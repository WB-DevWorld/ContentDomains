import { randomUUID } from 'node:crypto';
import { accountOf, db, expect, test, unique } from './fixtures.ts';

// Cancel an order that was not paid (M-224). Medusa is not here, so the order that is cancelled never
// reached its payment page: the server closes it without asking anybody. What Medusa answers is in shop-care.test.ts.
async function unpaid(account: string, url: string | null) {
  const id = randomUUID();
  await db.query(`INSERT INTO shop_orders(id,account_id,stage,method,country,area,lines,goods_total,currency,simulated,backend,store,payment_method,medusa_cart_id,goods_payment_url,delivery_quote,created_at)
    VALUES($1,$2,'awaiting-payment','pickup','GH','Matlao desk',$3::jsonb,76,'GHS',false,'medusa','cetech','paystack',$4,$5,0,now()-interval '20 minutes')`,
    [id, account, JSON.stringify([{ productId: 'sample-comb', title: 'Amber detangling comb', quantity: 2, unitPrice: 38 }]), url ? 'cart_' + id : null, url]);
  return id;
}

test('a member cancels an unpaid order, finds the items in the bag, and a notice opens its own order', async ({ open }) => {
  const buyer = unique('Efua Changer');
  const page = await open(buyer, '/shop/orders/');
  await expect(page.getByRole('heading', { name: 'No orders yet' })).toBeVisible();
  const account = await accountOf(buyer);
  const kept = await unpaid(account, 'https://checkout.example.test/pay');
  const order = await unpaid(account, null);
  await db.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'shop','Payment received for order 486','Paid.')", [randomUUID(), account, `shop:paid:${kept}`]);

  // A notice says when it came, and opens its own order.
  await page.goto('/activity/?tab=updates');
  const notice = page.getByRole('article').filter({ hasText: 'Payment received for order 486' });
  await expect(notice.locator('time')).toContainText(/\d{4}/);
  await notice.getByRole('link', { name: /Open your order/ }).click();
  await expect(page).toHaveURL(new RegExp(`/shop/orders/\\?order=${kept}`));
  await expect(page.locator(`#order-${kept}`)).toBeInViewport();
  await expect(page.locator(`#order-${kept}`)).toHaveAttribute('data-asked', 'true');

  const waiting = page.locator(`#order-${kept}`);
  await expect(waiting.getByText('We haven’t received a payment for this order.')).toBeVisible();
  await expect(waiting.getByRole('button', { name: 'Cancel order' })).toBeVisible();

  const card = page.locator(`#order-${order}`);
  await card.getByRole('button', { name: 'Cancel order' }).click();
  await card.getByRole('button', { name: 'Keep my order' }).click();
  await card.getByRole('button', { name: 'Cancel order' }).click();
  await card.getByRole('button', { name: 'Yes, cancel order' }).click();
  await expect(card.getByText(/You cancelled this order\./)).toBeVisible();
  await card.getByRole('link', { name: 'Open your bag' }).click();
  await expect(page.getByRole('main').getByText('Amber detangling comb').first()).toBeVisible();
  const { rows } = await db.query('SELECT id,stage FROM shop_orders WHERE account_id=$1', [account]);
  expect(Object.fromEntries(rows.map(row => [row.id, row.stage]))).toEqual({ [kept]: 'awaiting-payment', [order]: 'cancelled' });
  expect((await db.query('SELECT quantity FROM shop_bag_items WHERE account_id=$1', [account])).rows).toEqual([{ quantity: 2 }]);
});
