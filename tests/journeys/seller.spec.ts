import { randomUUID } from 'node:crypto';
import type { Page } from 'playwright/test';
import { accountOf, db, expect, giveRole, test, unique, type Maker } from './fixtures.ts';

/** A weekday this many weeks ahead, as the date boxes take it. 0 is Sunday. */
function dayAhead(weekday: number, weeks = 2) {
  const day = new Date(Date.now() + weeks * 7 * 86_400_000);
  day.setUTCDate(day.getUTCDate() + (weekday - day.getUTCDay() + 7) % 7);
  return day.toISOString().slice(0, 10);
}

async function choose(page: Page, maker: Maker, date: string, time: string) {
  await page.goto('/book/?offering=' + maker.serviceId);
  await page.getByLabel('Date').fill(date);
  await page.getByLabel('Time').fill(time);
}

async function book(page: Page, maker: Maker, date: string, time: string) {
  await choose(page, maker, date, time);
  await expect(page.getByText(/^that time is free/i)).toBeVisible();
  await page.getByRole('checkbox', { name: /not refundable/i }).check();
  await page.getByRole('button', { name: /^pay .*fee/i }).click();
  await page.getByRole('button', { name: /simulate paying/i }).click();
  await expect(page.getByRole('heading', { name: /booking sent/i })).toBeVisible();
}

const refundOf = async (person: string) => (await db.query('SELECT status,refund_status FROM bookings WHERE client_account_id=$1', [await accountOf(person)])).rows[0];

// Sell: a maker opens for business, and clients can only book when they are open (M-170).
test('a maker sets opening hours and a day off, and nobody can book outside them', async ({ open, maker }) => {
  await db.query("UPDATE accounts SET plan='Pro' WHERE id=$1", [maker.accountId]);
  const making = await open(maker.name, '/bookings/?tab=setup');
  await expect(making.getByRole('heading', { name: 'Taking bookings: On' })).toBeVisible();
  await making.getByRole('button', { name: 'Set your hours' }).click();
  await making.getByLabel('Monday opens').fill('09:00');
  await making.getByLabel('Monday closes').fill('17:00');
  await making.getByRole('button', { name: /use monday’s hours/i }).click();
  await making.getByRole('button', { name: 'Save hours' }).click();
  await expect(making.getByText('Mon to Sat 09:00–17:00')).toBeVisible();
  await making.getByRole('button', { name: 'Add days off' }).click();
  await making.getByLabel('First day off').fill(dayAhead(3));
  await making.getByRole('button', { name: 'Save days off' }).click();
  await expect(making.getByText('Added. Nobody can book you then.')).toBeVisible();

  const client = await open(unique('Yaa Client'));
  for (const [date, time, why] of [[dayAhead(0), '10:00', /closed on sundays/i], [dayAhead(3), '10:00', /is off that day/i], [dayAhead(2), '07:00', /open|hours/i]] as const) {
    await choose(client, maker, date, time);
    await expect(client.getByRole('main').getByText(why).filter({ visible: true }).first()).toBeVisible();
    await client.getByRole('checkbox', { name: /not refundable/i }).check();
    await expect(client.getByRole('button', { name: /^pay .*fee/i })).toBeDisabled();
  }
  await book(client, maker, dayAhead(2), '09:00');
});

// The page opened with its rules, so a new seller had to look for what was still missing (found in staff testing).
test('a new seller reads first what is left to do, and each step leads to its part', async ({ open }) => {
  const page = await open(unique('New Seller'), '/bookings/?tab=setup');
  await expect(page.getByRole('heading', { name: '2 steps left' })).toBeVisible();
  for (const [step, part] of [[/^Where you get paid/, 'Where you get paid'], [/^Opening hours/, 'Opening hours'], [/^Booking fee on a service/, 'Booking fees and clients at once']] as const) {
    await page.getByRole('link', { name: step }).click();
    await expect(page.getByRole('heading', { name: part })).toBeInViewport();
  }
});

// The booking fee follows whoever is the reason a visit doesn't happen (M-133).
test('a declined or cancelled booking gives the fee back, and a client who cancels does not', async ({ open, maker }) => {
  const [declined, dropped, changed] = ['Declined Client', 'Dropped Client', 'Changed Client'].map(unique);
  const pages = await Promise.all([declined, dropped, changed].map(name => open(name)));
  for (const [index, page] of pages.entries()) await book(page, maker, dayAhead(1 + index), '10:00');
  const making = await open(maker.name, '/bookings/?tab=seller');
  const card = (name: string) => making.getByRole('article').filter({ hasText: name });

  await card(declined).getByRole('button', { name: 'Decline', exact: true }).click();
  await card(declined).getByLabel('Tell the client why').fill('I travel that day.');
  await card(declined).getByRole('button', { name: 'Send: Decline' }).click();
  await expect(card(declined).getByText('Reason: I travel that day.')).toBeVisible();

  await card(dropped).getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(card(dropped).getByText('Confirmed', { exact: true })).toBeVisible();
  await card(dropped).getByRole('button', { name: 'Cancel booking', exact: true }).click();
  await card(dropped).getByLabel('Tell the client why').fill('My shop has no light.');
  await card(dropped).getByRole('button', { name: 'Send: Cancel booking' }).click();
  await expect(card(dropped).getByText('Reason: My shop has no light.')).toBeVisible();

  await pages[2].goto('/bookings/');
  // The page says first that the fee stays with the maker (M-200). A held Enter only asks.
  await pages[2].getByRole('button', { name: 'Cancel booking', exact: true }).focus();
  for (let press = 0; press < 4; press++) { await pages[2].keyboard.down('Enter'); await pages[2].waitForTimeout(60); }
  await pages[2].keyboard.up('Enter');
  await expect(pages[2].getByRole('alert').filter({ hasText: 'you don’t get the' })).toBeFocused();
  expect((await refundOf(changed)).status).not.toMatch(/^cancelled/);
  await pages[2].getByRole('button', { name: 'Cancel and lose the fee' }).click();
  await expect(pages[2].getByRole('button', { name: /^Cancel/ })).toHaveCount(0);

  await expect.poll(() => refundOf(declined)).toEqual({ status: 'declined', refund_status: 'simulated' });
  await expect.poll(() => refundOf(dropped)).toEqual({ status: 'cancelled_by_seller', refund_status: 'simulated' });
  expect(await refundOf(changed)).toEqual({ status: 'cancelled_by_client', refund_status: 'none' });
  await pages[0].goto('/bookings/');
  await expect(pages[0].getByText('Reason: I travel that day.')).toBeVisible();
  await expect(pages[0].getByText(/Refund: simulated/)).toBeVisible();
});

test('a client whose maker did not come tells Matlao, and staff give the fee back', async ({ open, maker }) => {
  const name = unique('Waiting Client');
  const client = await open(name);
  await book(client, maker, dayAhead(2), '10:00');
  const making = await open(maker.name, '/bookings/?tab=seller');
  await making.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(making.getByText('Confirmed', { exact: true })).toBeVisible();
  // The time comes and goes.
  await db.query("UPDATE bookings SET starts_at=now()-interval '5 hours', ends_at=now()-interval '1 hour' WHERE seller_account_id=$1", [maker.accountId]);
  await client.goto('/bookings/');
  await client.getByRole('button', { name: 'Seller didn’t show' }).click();
  await client.getByLabel('What happened?').fill('I waited an hour and nobody answered.');
  await client.getByRole('button', { name: 'Send: Seller didn’t show' }).click();
  await expect.poll(async () => (await refundOf(name)).status).toBe('disputed');

  const staff = unique('Mansa Moderator');
  const deciding = await open(staff);
  await giveRole(staff, 'moderator');
  await deciding.goto('/admin/bookings/');
  const report = deciding.getByRole('listitem').filter({ hasText: name });
  await report.getByLabel('Note').fill('The maker did not answer us either.');
  await report.getByRole('button', { name: 'Seller didn’t show: refund' }).click();
  await expect(deciding.getByText('Refund sent.')).toBeVisible();
  await expect.poll(async () => (await refundOf(name)).refund_status).toBe('simulated');
});

// The unit tests run one query at a time. This one really asks at the same moment (M-167).
test('eight clients press at the same moment and one gets the time', async ({ open, maker }) => {
  const pages = await Promise.all(Array.from({ length: 8 }, (_, index) => open(unique(`Racer ${index}`))));
  const startsAt = dayAhead(4) + 'T10:00:00.000Z';
  const answers = await Promise.all(pages.map(page => page.evaluate(async body => {
    const { csrfToken } = await (await fetch('/api/auth/me')).json();
    return (await fetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(body) })).status;
  }, { offeringId: maker.serviceId, mode: 'salon', startsAt, note: '', acceptRules: true, clientRequestId: randomUUID() })));
  expect(answers.filter(status => status === 201)).toHaveLength(1);
  expect(answers.filter(status => status === 409)).toHaveLength(7);
  expect((await db.query('SELECT 1 FROM bookings WHERE seller_account_id=$1', [maker.accountId])).rowCount).toBe(1);
});
