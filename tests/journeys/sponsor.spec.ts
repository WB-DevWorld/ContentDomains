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

// Issue 41 of the staff test: an empty name uses the account's, and a day that is already taken is named beside the price.
test('a business sees which days it books, which are taken, and the name that shows', async ({ maker, open }) => {
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const words = (iso: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z')).replace(',', '');
  const taken = day(42);
  await db.query(`INSERT INTO ad_sponsorships(id,spot_key,payer_account_id,payer_identity_id,sponsor_name,country,days,mode,share_percent,pricing,rate_micros,forecast_views,price_minor,currency,status)
    SELECT gen_random_uuid(),'category:wigs',$1,(SELECT id FROM identities WHERE account_id=$1),'Somebody else','GH',ARRAY[$2::date],'exclusive',100,'guaranteed',37500,100,1500,'GHS','active'`, [maker.accountId, taken]);
  const page = await open(maker.name, '/promote/sponsor/');
  await expect(page.getByRole('link', { name: 'Why sponsorship doesn’t change rankings' })).toBeVisible();
  await expect(page.getByLabel('Name to show')).toHaveAccessibleName(/Leave empty to use your account name\./);
  await page.getByLabel('Which page?').selectOption('category:wigs');
  await page.getByLabel('First day').fill(day(41));
  await page.getByLabel('Last day').fill(day(43));
  await page.getByRole('button', { name: 'See the price' }).click();
  await expect(page.getByText(`${words(day(41))} to ${words(day(43))}`)).toBeVisible();
  await expect(page.locator('dd').filter({ hasText: maker.name })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'One of these days can’t be booked' })).toContainText(`${words(taken)}: an exclusive sponsor already has it`);
  await expect(page.getByRole('button', { name: /^Book and pay/ })).toHaveCount(0);
  await page.getByLabel('Last day').fill(day(41));
  await page.getByRole('button', { name: 'See the price' }).click();
  await expect(page.getByRole('button', { name: /^Book and pay/ })).toBeVisible();
});
