import type { Browser, BrowserContextOptions, Page } from 'playwright/test';
import { accountOf, db, expect, giveRole, signIn, test, unique } from './fixtures.ts';

// Sales by country: plans, promotions and sponsored pages are sold in Ghana first, and an admin opens another country (M-235).
// The other journeys run at the same time without a country, so this one changes Kenya only.
const from = async (browser: Browser, options: BrowserContextOptions, country: string): Promise<Page> =>
  (await browser.newContext({ ...options, extraHTTPHeaders: { 'cf-ipcountry': country } })).newPage();
const post = (page: Page, path: string, data: unknown) => page.evaluate(async ([address, body]) => {
  const { csrfToken } = await (await fetch('/api/auth/me')).json();
  const answer = await fetch(address as string, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken }, body: JSON.stringify(body) });
  return { status: answer.status, message: (await answer.json()).message };
}, [path, data] as const);

test('a member in Kenya reads that plans are not sold there, pays nothing, and buys once an admin opens it; Ghana sells all along', async ({ browser, contextOptions, open }) => {
  await db.query("UPDATE commercial_settings SET value=jsonb_set(value::jsonb,'{checkoutEnabled}','true'::jsonb) WHERE key='billing'");
  const [boss, kenyan, ghanaian] = [unique('Adwoa Admin'), unique('Wanjiru Member'), unique('Ama Member')];
  const desk = await open(boss);
  await giveRole(boss, 'admin');
  const nairobi = await from(browser, contextOptions, 'KE');
  const accra = await from(browser, contextOptions, 'GH');
  await signIn(nairobi, kenyan, '/plans/');
  await signIn(accra, ghanaian, '/plans/');

  // Not sold: said at the top, no button to buy, nothing in the menus, and the server refuses the payment itself.
  await expect(nairobi.getByRole('note').filter({ hasText: 'Plans aren’t sold in Kenya yet. Everything free works as usual.' })).toBeVisible();
  await nairobi.getByRole('radio', { name: /^Pro/ }).click();
  await expect(nairobi.getByRole('button', { name: 'Choose Pro' })).toHaveCount(0);
  for (const payWith of ['wallet', undefined]) {
    const quote = await nairobi.evaluate(async () => {
      const { csrfToken } = await (await fetch('/api/auth/me')).json();
      return (await fetch('/api/billing/quote', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken }, body: JSON.stringify({ plan: 'Pro', interval: 'monthly' }) })).json();
    });
    expect(await post(nairobi, '/api/billing/choose', { plan: 'Pro', interval: 'monthly', agreed: quote.agreed, payWith })).toEqual({ status: 403, message: 'Plans aren’t sold in Kenya yet. Everything free works as usual. Nothing was charged.' });
  }
  expect(await post(nairobi, '/api/wallet/top-ups', { amount: '20', acceptRules: true })).toMatchObject({ status: 403, message: expect.stringContaining('You can’t add money where you are yet') });
  expect((await db.query('SELECT count(*)::int AS n FROM billing_invoices WHERE account_id=$1', [await accountOf(kenyan)])).rows[0].n).toBe(0);
  await nairobi.goto('/promote/');
  await expect(nairobi.getByText('Promotions aren’t sold in Kenya yet.')).toBeVisible();
  await nairobi.goto('/promote/sponsor/');
  await expect(nairobi.getByText('Sponsored pages aren’t sold in Kenya yet.')).toBeVisible();
  await expect(nairobi.getByRole('button', { name: 'See the price' })).toHaveCount(0);

  // The same member, whose account only guessed Kenya at sign-in, is in Ghana now: nothing holds them back.
  await nairobi.context().setExtraHTTPHeaders({ 'cf-ipcountry': 'GH' });
  await nairobi.goto('/plans/');
  await nairobi.getByRole('radio', { name: /^Pro/ }).click();
  await expect(nairobi.getByRole('button', { name: 'Choose Pro' })).toBeVisible();
  await nairobi.context().setExtraHTTPHeaders({ 'cf-ipcountry': 'KE' });

  // Ghana pays as before.
  await accra.getByRole('radio', { name: /^Pro/ }).click();
  await expect(accra.getByRole('button', { name: 'Choose Pro' })).toBeVisible();

  // An admin opens plans in Kenya, and only plans.
  const turn = async (on: boolean) => {
    await desk.goto('/admin/countries/');
    const plans = desk.getByRole('switch', { name: 'Kenya Plans', exact: true });
    await expect(plans).toHaveAttribute('aria-checked', String(!on));
    await plans.click();
    await expect(desk.getByText(`After saving: Kenya: plans ${on ? 'on' : 'off'}`)).toBeVisible();
    await desk.getByRole('button', { name: 'Save what is sold' }).click();
    await expect(desk.getByText('Saved. It counts from the next payment on.')).toBeVisible();
  };
  await turn(true);
  await nairobi.goto('/plans/');
  await nairobi.getByRole('radio', { name: /^Pro/ }).click();
  await nairobi.getByRole('button', { name: 'Choose Pro' }).click();
  await nairobi.getByRole('dialog').getByRole('button', { name: 'Confirm and go to payment' }).click();
  await expect(nairobi.getByRole('dialog').getByRole('heading', { name: 'One step left: your payment' })).toBeVisible();
  await nairobi.goto('/promote/');
  await expect(nairobi.getByText('Promotions aren’t sold in Kenya yet.')).toBeVisible();

  // Closed again: a payment that was already open can still be finished.
  await turn(false);
  await nairobi.goto('/plans/');
  await nairobi.getByRole('button', { name: /^Simulate payment/ }).first().click();
  await expect(nairobi.getByText(/You are on Pro/)).toBeVisible();
  for (const page of [nairobi, accra]) await page.context().close();
});
