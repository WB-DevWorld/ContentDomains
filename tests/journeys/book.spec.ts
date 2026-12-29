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

// Book: a client books and pays, nobody else gets that time, the visit is completed, and the client reviews it.
// The payment is the server's own labelled simulation; no money and no payment company is involved.
test('a client books a time, the maker confirms it, the visit is completed, and the client reviews it', async ({ open, maker, page }) => {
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

  // The client says how it went (M-201). It is too early to say how it lasted.
  await client.getByRole('link', { name: 'Review this visit' }).click();
  await expect(client.getByText('How did it last?')).toHaveCount(0);
  await client.getByRole('button', { name: 'Post review' }).click();
  await expect(client.getByText('Choose a rating first.')).toBeVisible();
  await client.getByRole('radio', { name: /excellent/i }).check();
  await client.getByLabel('What should others know?').fill('Neat parts and she was on time.');
  await client.getByRole('button', { name: 'Post review' }).click();
  await expect(client.getByRole('heading', { name: 'Your review is posted' })).toBeFocused();
  await client.getByRole('button', { name: 'Change it' }).click();
  await expect(client.getByRole('radio', { name: /excellent/i })).toBeFocused();

  // Two weeks after the visit the same page asks how it lasted, and keeps the first words.
  await db.query("UPDATE bookings SET starts_at=starts_at-interval '14 days', ends_at=ends_at-interval '14 days' WHERE seller_account_id=$1 AND status='completed'", [maker.accountId]);
  await client.reload();
  await expect(client.getByLabel('What should others know?')).toHaveValue('Neat parts and she was on time.');
  await client.getByRole('radio', { name: 'Lasted well' }).check();
  await client.getByRole('button', { name: 'Save changes' }).click();
  await expect(client.getByText('Lasted well, said after 2 weeks')).toBeVisible();

  // Everyone sees it on the maker's profile, with how the reviewer knows the maker.
  await page.goto('/profile/?id=' + maker.accountId);
  const review = page.getByRole('listitem').filter({ hasText: 'Neat parts and she was on time.' });
  await expect(review.getByText('Booked through Matlao')).toBeVisible();
  await expect(review.getByText('Lasted well, said after 2 weeks')).toBeVisible();
});

// A maker cancels a paid booking: they read first what it will cost them, then owe exactly that (M-211).
test('a maker who cancels a paid booking is told what they will owe, and the client is refunded', async ({ open, maker }) => {
  const client = await open(unique('Ama Client'));
  await askForTen(client, maker);
  await client.getByRole('button', { name: /simulate paying/i }).click();
  await expect(client.getByRole('heading', { name: /booking sent/i })).toBeVisible();

  const making = await open(maker.name, '/bookings/?tab=seller');
  await making.getByRole('button', { name: 'Decline', exact: true }).click();
  const warning = making.getByText(/the client gets the whole booking fee back\. your share, GHS [\d.,]+, is added to what you owe matlao/i);
  await expect(warning).toBeVisible();
  const share = /your share, (GHS [\d.,]*\d)/i.exec(await warning.innerText())![1];
  await making.getByLabel(/tell the client why/i).fill('Fully booked that day');
  await making.getByRole('button', { name: 'Send: Decline' }).click();
  await expect(making.getByText(`Your share of the refund, ${share}, was added to what you owe Matlao.`)).toBeVisible();
  await making.getByRole('tab', { name: 'Take bookings' }).click();
  await expect(making.getByRole('heading', { name: `You owe Matlao ${share}` })).toBeVisible();

  await client.goto('/bookings/');
  await expect(client.getByText(/refund: simulated/i)).toBeVisible();
});
