import { accountOf, db, expect, test, unique } from './fixtures.ts';

const spent = async (person: string) => (await db.query("SELECT count(*)::int AS times, coalesce(-sum(amount_minor),0)::int AS minor FROM wallet_entries WHERE account_id=$1 AND reference_type='ad_sponsorship'", [await accountOf(person)])).rows[0];
const amount = (text: string | null) => Math.round(Number(/([\d,]+\.\d\d)/.exec(text ?? '')![1].replace(/,/g, '')) * 100);

// Sponsor a page (M-132, M-211): the wallet pays the price on the button or nothing, and only once.
// The wallet money is written directly and labelled as simulated; no payment company is involved.
test('a business books a page at the price it saw, and pays once when the answer is lost', async ({ maker, open }) => {
  await db.query(`INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated)
    VALUES(gen_random_uuid(),$1,'top_up',5000000,'GHS','wallet_topup',gen_random_uuid(),true)`, [maker.accountId]);
  await db.query("UPDATE ad_spots SET floor_micros=37500 WHERE key='category:locs'");
  const page = await open(maker.name, '/promote/sponsor/');
  await page.getByLabel('Which page?').selectOption('category:locs');
  await page.getByRole('button', { name: 'See the price' }).click();
  const pay = page.getByRole('button', { name: /^Book and pay/ });
  const first = amount(await pay.textContent());

  // The price goes up while the member reads: nothing is paid, and the button shows the new price.
  await db.query("UPDATE ad_spots SET floor_micros=375000 WHERE key='category:locs'");
  await pay.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Nothing was charged' })).toBeVisible();
  await expect.poll(async () => amount(await pay.textContent())).toBeGreaterThan(first);
  expect(await spent(maker.name)).toEqual({ times: 0, minor: 0 });

  // The booking arrives, but its answer is lost on the way back.
  const price = amount(await pay.textContent());
  let sent: unknown;
  await page.route('**/api/ads/sponsorships', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    sent = route.request().postDataJSON();
    await route.fetch();
    await route.abort();
  });
  await pay.click();
  await expect(page.getByText(/couldn’t confirm this payment/)).toBeVisible();
  await page.unroute('**/api/ads/sponsorships');
  await page.getByRole('button', { name: 'Check now' }).click();
  await expect(page.getByText(/Booked and paid from your wallet/)).toBeVisible();
  await expect(page.getByText(/Locs · In review/)).toBeVisible();

  // The very same request once more, as a browser or a network may send it: still one payment.
  const repeated = await page.evaluate(async body => {
    const { csrfToken } = await (await fetch('/api/auth/me')).json();
    return (await fetch('/api/ads/sponsorships', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(body) })).status;
  }, sent);
  expect(repeated).toBeLessThan(300);
  expect(await spent(maker.name)).toEqual({ times: 1, minor: price });
});
