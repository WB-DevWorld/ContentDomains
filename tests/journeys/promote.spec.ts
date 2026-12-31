import { randomUUID } from 'node:crypto';
import { accountOf, anotherLook, db, expect, test, unique, type Maker } from './fixtures.ts';

const LIMIT = 'This is what your budget can buy, not a promise. If fewer people view posts in the places and interests you choose, you will get fewer views.';
const explored = (area: string, people: number) => db.query(`INSERT INTO promotion_audience(day,country,area,viewer_key)
  SELECT current_date,'GH',lower($1),'g:'||gen_random_uuid() FROM generate_series(1,$2)`, [area, people]);

// Promote (M-058, M-226): the range a budget buys comes from the prices alone, so it is the same at the budget and
// at the payment, in a small area and in the whole country, however few people visit. Payment is simulated.
test('a member sees one honest range before paying, and a place almost nobody explores is refused with a way on', async ({ maker, open }) => {
  await explored('', 25);
  await explored('Osu', 25);
  const page = await open(maker.name, `/promote/?post=${maker.postId}`);
  const range = 'about 500 to 3,000 views'; // GHS 75, with enquiries about the post's own service counted.
  const budgetStep = async () => {
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { name: 'How much do you want to spend?' })).toBeVisible();
    await page.getByRole('radio', { name: /^GHS 75/ }).check();
    await expect(page.getByRole('radio', { name: `GHS 75 Buys ${range}` })).toBeVisible();
    await expect(page.getByText(LIMIT)).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { name: 'Check and pay' })).toBeVisible();
  };
  const choosePlace = async (name: string) => {
    await page.getByRole('radio', { name: /^One town or area/ }).check();
    await page.getByRole('searchbox', { name: 'Which town or area?' }).fill(name);
    await page.getByRole('list', { name: 'Matching places' }).getByRole('button').first().click();
  };

  // Everyone in Ghana: 25 people explored it, far fewer than 3,000 views, and still the same range.
  await budgetStep();
  await expect(page.getByText('About 500 to 3,000 views')).toBeVisible();
  await expect(page.getByText(LIMIT)).toBeVisible();
  await expect(page.getByText(/Likely in/)).toHaveCount(0);

  // A place almost nobody explored: refused before anything is paid, with the wider area one press away.
  const quiet = (await db.query("SELECT name FROM places WHERE country_code='GH' AND status='approved' AND name='Nima' LIMIT 1")).rows[0].name;
  await page.getByRole('button', { name: 'Change who sees it' }).click();
  await choosePlace(quiet);
  await budgetStep();
  await expect(page.getByRole('alert').filter({ hasText: `Too few people explored ${quiet}` })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Pay GHS/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Change who sees it' })).toHaveCount(2);
  await page.getByRole('button', { name: 'Show it to everyone in Ghana' }).click();
  await expect(page.getByText('About 500 to 3,000 views')).toBeVisible();

  // One area: the same range and the same words, then the payment.
  await page.getByRole('button', { name: 'Change who sees it' }).click();
  await choosePlace('Osu');
  await budgetStep();
  await expect(page.getByText('About 500 to 3,000 views')).toBeVisible();
  await expect(page.getByText(LIMIT)).toBeVisible();
  await page.getByRole('button', { name: 'Pay GHS 75.00 (simulated)' }).click();
  await expect(page.getByRole('heading', { name: 'Paid. We’ve got it from here' })).toBeVisible();
  const paid = await db.query("SELECT status,budget_minor::int AS budget FROM promotion_campaigns WHERE payer_account_id=$1 AND status<>'cancelled'", [await accountOf(maker.name)]);
  expect(paid.rows).toEqual([{ status: 'in_review', budget: 7500 }]);
});

/** A promotion that staff approved some days ago, at the prices and lengths a real one has. */
async function runningFor(maker: Maker, daysAgo: number, place: string | null): Promise<string> {
  const id = randomUUID();
  await db.query(`INSERT INTO promotion_campaigns(id,payer_account_id,payer_identity_id,post_id,creator_account_id,country,place_id,currency,budget_minor,base_micros,click_multiplier,enquiry_multiplier,guaranteed_impressions,delivery_days,attribution_hours,status,simulated,starts_at,ends_at,interests,hours,frequency_cap,placements)
    SELECT $1,$2,(SELECT id FROM identities WHERE account_id=$2),$3,$2,'GH',(SELECT id FROM places WHERE name=$5 AND country_code='GH' AND status='approved' LIMIT 1),'GHS',7500,25000,4,6,750,7,24,'active',true,now()-$4*interval '1 day',now()+(7-$4)*interval '1 day','{}','{}',7,'{search,feed}'`, [id, maker.accountId, maker.postId, daysAgo, place]);
  return id;
}

// Results (issue 26 of the staff test): the number a member reads is the number Matlao recorded, beside the range the
// budget bought; a slow promotion gets a change that Matlao's own counts support; and changing who sees it is free.
test('a member reads the real counts of a running promotion and widens who sees it at no cost', async ({ maker, open }) => {
  const id = await runningFor(maker, 2, 'Osu');
  await db.query(`INSERT INTO ad_traffic(day,hour,surface,scope,country,area,viewer_key,signed_in,views)
    SELECT current_date-1,12,'explore','filtered','GH','','g:'||gen_random_uuid(),false,1 FROM generate_series(1,40)`);
  // A paid result never stands alone, so the maker's other look is there to stand beside.
  await anotherLook(maker);
  const viewer = await open(unique('Yaa Viewer'), '/explore/?area=Osu&q=scalp');
  const slot = viewer.locator('article').filter({ hasText: maker.title }).filter({ hasText: 'Sponsored' });
  await slot.scrollIntoViewIfNeeded();
  const recorded = async () => (await db.query('SELECT count(*)::int AS n FROM promotion_impressions WHERE campaign_id=$1', [id])).rows[0].n;
  await expect.poll(recorded).toBe(1);

  // The post's own service stands in the paid result (M-226), opens over it, and counts as opening the post.
  const service = slot.getByRole('link', { name: maker.service });
  await expect(service).toContainText('By ' + maker.name);
  await expect(service).toContainText('from GH₵400');
  await service.click();
  const sheet = viewer.getByRole('dialog', { name: maker.service });
  await expect(sheet.getByRole('link', { name: 'Book', exact: true })).toBeVisible();
  const charged = async () => (await db.query('SELECT kind,amount_micros::int AS amount FROM promotion_ledger WHERE campaign_id=$1 ORDER BY amount_micros', [id])).rows;
  await expect.poll(charged).toEqual([{ kind: 'impression', amount: 25000 }, { kind: 'click', amount: 75000 }]);

  // They book it and pay the booking fee: the promotion counts it and charges nothing for it.
  await sheet.getByRole('link', { name: 'Book', exact: true }).click();
  await viewer.getByLabel('Date').fill(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
  await viewer.getByLabel('Time').fill('10:00');
  await expect(viewer.getByText(/^that time is free/i)).toBeVisible();
  await viewer.getByRole('checkbox', { name: /not refundable/i }).check();
  await viewer.getByRole('button', { name: /^pay .*fee/i }).click();
  await viewer.getByRole('button', { name: /simulate paying/i }).click();
  await expect(viewer.getByRole('heading', { name: /booking sent/i })).toBeVisible();
  expect(await charged()).toHaveLength(2);

  const page = await open(maker.name, '/promote/results/');
  await expect(page.locator('.prm-numbers > div').filter({ hasText: 'Bookings' })).toHaveText('Bookings1');
  await expect(page.getByText('Bookings are with you, by people who saw this promotion, and don’t use your budget.', { exact: false })).toBeVisible();
  await expect(page.getByText('1 view so far. Your budget can buy about 750 to 3,000 views.')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Budget used' })).toHaveAttribute('aria-valuetext', 'less than 1%');
  await expect(page.getByText(/^Less than 1% used: GHS 0\.10 of GHS 75/)).toBeVisible();
  await page.getByText('Where people see it').click();
  await expect(page.getByText('On phones and laptops: in Explore, when people look at posts from Osu.', { exact: false })).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Views are coming in slowly' })).toBeVisible();
  await page.getByRole('button', { name: 'Show it in all of Ghana' }).click();
  await expect(page.getByText('Saved. It can take up to 30 minutes until only these people see it.')).toBeFocused();
  await expect(page.getByText('On a phone: in Explore when people search or filter', { exact: false })).toBeVisible();

  await page.getByRole('link', { name: 'Change who sees it' }).click();
  await expect(page.getByRole('heading', { name: 'Change who sees it' })).toBeFocused();
  await expect(page.getByText('You pay nothing more. The post stays the same, and the 1 view already counted stays.')).toBeVisible();
  await page.getByRole('button', { name: 'Keep it as it is' }).click();
  await expect(page.getByRole('link', { name: 'Change who sees it' })).toBeFocused();
  await page.getByRole('link', { name: 'Change who sees it' }).click();
  await page.getByText('More options').click();
  await page.getByRole('checkbox', { name: 'Braids' }).check();
  await page.getByRole('button', { name: 'Save who sees it' }).click();
  await expect(page.getByText('Saved. It can take up to 30 minutes until only these people see it.')).toBeFocused();
  await expect(page.getByText('1 view so far.', { exact: false })).toBeVisible();
  const row = (await db.query('SELECT place_id,interests,budget_minor::int AS budget,status FROM promotion_campaigns WHERE id=$1', [id])).rows[0];
  expect(row).toEqual({ place_id: null, interests: ['Braids'], budget: 7500, status: 'active' });
  expect(await recorded()).toBe(1);
});

// Several at once (M-108): the first quote is altered on its way, so it stands for prices that moved while the member read.
test('several promotions are paid only after the member has seen what the budget buys now', async ({ maker, open }) => {
  await explored('', 25);
  const page = await open(maker.name, '/promote/several/');
  let quotes = 0;
  await page.route('**/api/promotions/bundle/quote', async route => {
    const answer = await route.fetch(); const body = await answer.json();
    if (++quotes === 1) { body.baseImpressionMicros /= 2; body.agreed.digest = 'older'; }
    await route.fulfill({ response: answer, json: body });
  });
  await page.getByRole('checkbox').first().check();
  await page.getByRole('radio', { name: /^GHS 75/ }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('about 1,500 to 6,000 views', { exact: false })).toBeVisible();
  const pay = page.getByRole('button', { name: /Mobile Money|simulated/i }).first();
  await pay.click();
  await expect(page.getByRole('alert').filter({ hasText: 'What your budget buys has changed since you looked. Nothing was charged.' })).toBeVisible();
  await expect(page.getByText('about 750 to 3,000 views', { exact: false })).toBeVisible();
  const bundles = async () => (await db.query('SELECT count(*)::int AS n FROM promotion_bundles WHERE payer_account_id=$1', [maker.accountId])).rows[0].n;
  expect(await bundles()).toBe(0);
  await pay.click();
  await expect(page.getByRole('heading', { name: /^One thing left: pay GHS 75/ })).toBeVisible();
  expect(await bundles()).toBe(1);
});

test('one promotion is not paid when its prices moved after the summary was shown', async ({ maker, open }) => {
  await explored('', 25);
  const page = await open(maker.name, `/promote/?post=${maker.postId}&step=pay`);
  let quotes = 0;
  await page.route('**/api/promotions/quote', async route => {
    const answer = await route.fetch(); const body = await answer.json();
    if (++quotes === 1) body.baseImpressionMicros /= 2;
    await route.fulfill({ response: answer, json: body });
  });
  await page.reload();
  const pay = page.getByRole('button', { name: /^Pay GHS .*\(simulated\)/ });
  await pay.click();
  await expect.poll(() => quotes).toBeGreaterThan(1);
  await expect(page.getByRole('alert').filter({ hasText: 'What your budget buys has just changed. Nothing was charged.' })).toBeVisible();
  const states = async () => (await db.query('SELECT status FROM promotion_campaigns WHERE payer_account_id=$1 ORDER BY created_at', [maker.accountId])).rows.map(row => row.status);
  expect(await states()).toEqual([]);
  await pay.click();
  await expect(page.getByRole('heading', { name: 'Paid. We’ve got it from here' })).toBeVisible();
  expect(await states()).toEqual(['in_review']);
});

test('a payment for several that arrives late is found by the next press, not paid again', async ({ maker, open }) => {
  await explored('', 25);
  const page = await open(maker.name, '/promote/several/');
  let late: { headers: Record<string, string>; data: unknown } | undefined;
  await page.route('**/api/promotions/bundle/checkout', async route => {
    if (late) return route.continue();
    late = { headers: await route.request().allHeaders(), data: route.request().postDataJSON() };
    await route.abort();
  });
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: 'Next' }).click();
  const pay = page.getByRole('button', { name: /^Pay GHS .*\(simulated\)/ });
  await pay.click();
  await page.getByRole('button', { name: 'Check now' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'did not go through' })).toBeVisible();
  // Only now does the first request reach the server.
  expect(await page.evaluate(async ({ data, token }) => (await fetch('/api/promotions/bundle/checkout?late=1', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token }, body: JSON.stringify(data) })).status,
    { data: late!.data, token: late!.headers['x-csrf-token'] })).toBeLessThan(300);
  await pay.click();
  await expect(page.getByRole('heading', { name: /^One thing left: pay/ })).toBeVisible();
  expect((await db.query('SELECT count(*)::int AS n FROM promotion_bundles WHERE payer_account_id=$1', [maker.accountId])).rows[0].n).toBe(1);
});
