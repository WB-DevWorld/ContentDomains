import { accountOf, db, expect, test, unique } from './fixtures.ts';

const planOf = async (person: string) => (await db.query('SELECT plan FROM accounts WHERE id=$1', [await accountOf(person)])).rows[0].plan;

// Change plan (M-190): what you get, what you give up, what it costs and when, before anything changes.
// The payment is the server's own labelled simulation; no money and no payment company is involved.
test('a member sees what a plan change means before it happens, then upgrades, steps down and cancels', async ({ open }) => {
  await db.query("UPDATE commercial_settings SET value=jsonb_set(value::jsonb,'{checkoutEnabled}','true'::jsonb) WHERE key='billing'");
  const name = unique('Akua Member');
  const page = await open(name, '/plans/');
  const review = page.getByRole('dialog');

  // Three plans lead, each by its goal (M-203); the others are one press away and stay on sale.
  await expect(page.getByRole('radio')).toHaveCount(3);
  await expect(page.getByRole('radio', { name: /^Pro Work with clients full time/ })).toBeVisible();
  await page.getByText('Other plans: Plus and Ultra').click();
  await expect(page.getByRole('radio')).toHaveCount(5);
  await page.getByRole('radio', { name: /^Ultra/ }).click();
  await expect(page.getByRole('button', { name: 'Choose Ultra' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('radio', { name: /^Plus/ })).toBeChecked();

  // Looking changes nothing, and Escape is a safe way out that returns to the same button.
  await page.getByRole('radio', { name: /^Pro/ }).click();
  const choose = page.getByRole('button', { name: 'Choose Pro' });
  await choose.click();
  await expect(review.getByRole('heading', { name: 'Start Pro?' })).toBeFocused();
  await expect(review.getByText(/until then nothing changes/i)).toBeVisible();
  await expect(review.getByRole('heading', { name: 'What you get' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(review).toHaveCount(0);
  await expect(choose).toBeFocused();
  expect((await db.query('SELECT count(*)::int AS n FROM billing_invoices WHERE account_id=$1', [await accountOf(name)])).rows[0].n).toBe(0);

  // Confirming is not paying: the plan is the old one until the payment arrives.
  await choose.click();
  await review.getByRole('button', { name: 'Confirm and go to payment' }).click();
  await expect(review.getByRole('heading', { name: 'One step left: your payment' })).toBeVisible();
  await expect(review.getByText(/your plan has not changed yet/i)).toBeVisible();
  expect(await planOf(name)).toBe('Free');
  await review.getByRole('button', { name: 'See the payment' }).click();
  await page.getByRole('button', { name: /^Simulate payment/ }).first().click();
  await expect(page.getByText(/You are on Pro/)).toBeVisible();

  // Stepping down: what is lost is listed, nothing is paid, and Pro stays until the date.
  await page.getByRole('radio', { name: /^Basic/ }).click();
  await page.getByRole('button', { name: 'Move down to Basic' }).click();
  await expect(review.getByRole('heading', { name: 'What you give up' })).toBeVisible();
  await expect(review.getByText('Keep your narration private')).toBeVisible();
  await expect(review.getByText(/changing your plan deletes nothing/i)).toBeVisible();
  await review.getByRole('button', { name: 'Confirm change' }).click();
  await expect(review.getByRole('heading', { name: 'All set' })).toBeVisible();
  await review.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText(/Basic \(monthly\) starts when this period ends/)).toBeVisible();
  expect(await planOf(name)).toBe('Pro');

  // The price moved while the member was looking: nothing happens, and the new price is shown.
  await page.getByRole('radio', { name: /^Max/ }).click();
  await page.getByRole('button', { name: 'Upgrade to Max' }).click();
  await expect(review.getByText(/this replaces the change to Basic/i)).toBeVisible();
  await db.query("UPDATE account_subscriptions SET scheduled_plan=NULL,scheduled_interval=NULL,version=version+1 WHERE account_id=$1", [await accountOf(name)]);
  await review.getByRole('button', { name: 'Confirm and go to payment' }).click();
  await expect(review.getByRole('alert')).toContainText(/nothing was changed/i);
  await expect(review.getByText(/this replaces the change to Basic/i)).toHaveCount(0);
  await review.getByRole('button', { name: 'Keep current plan' }).click();

  // Cancelling is one press away from the billing period, and says until when everything stays.
  await page.getByRole('button', { name: 'Cancel my plan' }).first().click();
  await expect(review.getByRole('heading', { name: 'Cancel your Pro plan?' })).toBeVisible();
  await expect(review.getByText(/you keep everything in Pro until/i)).toBeVisible();
  await review.getByRole('button', { name: 'Cancel my plan' }).click();
  await expect(review.getByRole('heading', { name: 'All set' })).toBeVisible();
  await review.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('Your plan will not renew.')).toBeVisible();
  expect(await planOf(name)).toBe('Pro');
});
