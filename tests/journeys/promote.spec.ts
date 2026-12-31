import { accountOf, db, expect, test } from './fixtures.ts';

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
