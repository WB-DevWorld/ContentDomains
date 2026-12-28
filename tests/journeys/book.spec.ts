import type { Page } from 'playwright/test';
import { db, expect, test, unique, type Maker } from './fixtures.ts';

const inTwoWeeks = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

async function chooseTen(page: Page, maker: Maker) {
  await page.goto('/book/?offering=' + maker.serviceId);
  await page.getByLabel('Date').fill(inTwoWeeks);
  await page.getByLabel('Time').fill('10:00');
}

async function askForTen(page: Page, maker: Maker) {
  await chooseTen(page, maker);
  await expect(page.getByText(/^that time is free/i)).toBeVisible();
  await page.getByRole('checkbox', { name: /not refundable/i }).check();
  await page.getByRole('button', { name: /^pay .*fee/i }).click();
}

// Book: a client books and pays, nobody else gets that time, and the visit is completed.
// The payment is the server's own labelled simulation; no money and no payment company is involved.
test('a client books a time, the maker confirms it, and the visit is completed', async ({ open, maker }) => {
  const client = await open(unique('Yaa Client'));
  await askForTen(client, maker);
  await client.getByRole('button', { name: /simulate paying/i }).click();
  await expect(client.getByRole('heading', { name: /booking sent/i })).toBeVisible();

  // The same time is refused as soon as it is chosen, before anyone else can pay for it (M-167, M-169).
  const late = await open(unique('Esi Client'));
  await chooseTen(late, maker);
  await expect(late.getByText(/^that time is fully booked/i)).toBeVisible();
  await late.getByRole('checkbox', { name: /not refundable/i }).check();
  await expect(late.getByRole('button', { name: /^pay .*fee/i })).toBeDisabled();

  const making = await open(maker.name, '/bookings/?tab=seller');
  await making.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(making.getByText(/^confirmed$/i)).toBeVisible();
  await client.goto('/bookings/');
  await expect(client.getByRole('main').getByText(maker.service)).toBeVisible();
  await expect(client.getByText(/^confirmed$/i)).toBeVisible();

  // The client asks for a later time; it moves only when the maker accepts (M-200).
  await client.getByRole('button', { name: 'Suggest another time' }).click();
  await client.getByLabel('New time').fill('15:00');
  await expect(client.getByText(/^that time is free/i)).toBeVisible();
  await client.getByRole('button', { name: 'Send suggestion' }).click();
  await expect(client.getByText(/^you suggested/i)).toBeVisible();
  await making.reload();
  await making.getByRole('button', { name: 'Accept new time' }).click();
  await expect(making.getByText(/^moved by agreement/i)).toBeVisible();

  // Two weeks later: the visit has started, so the maker can mark it done.
  await db.query("UPDATE bookings SET starts_at=starts_at-interval '15 days', ends_at=ends_at-interval '15 days' WHERE seller_account_id=$1 AND status='confirmed'", [maker.accountId]);
  await making.reload();
  await making.getByRole('button', { name: /mark done/i }).click();
  await expect(making.getByRole('button', { name: /mark done/i })).toHaveCount(0);
  await client.reload();
  await expect(client.getByText(/^(completed|done)$/i)).toBeVisible();
});
