import { accountOf, db, expect, test, unique } from './fixtures.ts';

// The front of the shop (M-224). The samples never run out, so the answer of GET /api/shop is changed
// on its way to the browser: one product becomes sold out, as the server sends it.
test('a sold-out product stands last, cannot be bought, and offers to tell the member when it is back', async ({ open }) => {
  const member = unique('Esi Waiter');
  const page = await open(member, '/help/');
  await page.route(/\/api\/shop(\?|$)/, async route => {
    const answer = await route.fetch(); const body = await answer.json();
    const out = (p: { id: string }) => p.id === 'sample-comb';
    await route.fulfill({ response: answer, json: { ...body, products: body.products.filter((p: { id: string }) => !out(p)), soldOut: body.products.filter(out).map((p: object) => ({ ...p, stock: 0 })) } });
  });
  await page.goto('/shop/');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'The Matlao shop' })).toBeVisible();
  const last = main.locator('.shp-card').last();
  await expect(last.getByRole('heading', { name: 'Amber detangling comb' })).toBeVisible();
  await expect(last.getByText('Sold out', { exact: true })).toBeVisible();
  await expect(last.getByRole('button', { name: 'Add to bag' })).toHaveCount(0);
  await last.getByRole('button', { name: /^Tell me when it’s back/ }).click();
  await expect(last.getByRole('button', { name: /^Stop telling me about/ })).toBeFocused();
  await expect.poll(async () => (await db.query("SELECT 1 FROM shop_saves WHERE account_id=$1 AND product_id='sample-comb' AND notify_stock", [await accountOf(member)])).rowCount).toBe(1);
  if (process.env.SHOTS) for (const width of [320, 1280]) { await page.setViewportSize({ width, height: 900 }); await page.screenshot({ path: `${process.env.SHOTS}/shelf-${width}.png`, fullPage: true }); }
});

test('a country without a shop says so in the list, and one press goes back to Ghana', async ({ page }) => {
  await page.goto('/shop/');
  const main = page.getByRole('main'); const country = main.getByRole('combobox', { name: 'Shopping in' });
  await expect(country).toHaveValue('GH');
  await expect(country.getByRole('option', { name: 'Ghana', exact: true })).toHaveCount(1);
  await main.getByRole('searchbox').fill('comb'); await main.getByRole('searchbox').press('Enter'); // Also with a search still on.
  await expect(page).toHaveURL(/q=comb/);
  const closed = country.getByRole('option', { name: /not open yet/ }).first();
  await country.selectOption((await closed.getAttribute('value'))!);
  await expect(main.getByRole('heading', { name: /hasn’t opened in/ })).toBeVisible();
  if (process.env.SHOTS) for (const width of [320, 1280]) { await page.setViewportSize({ width, height: 900 }); await page.screenshot({ path: `${process.env.SHOTS}/closed-${width}.png` }); }
  await main.getByRole('button', { name: 'Shop in Ghana' }).click();
  await expect(country).toHaveValue('GH');
  await expect(main.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(main.getByRole('link', { name: /amber detangling comb/i }).first()).toBeVisible();
});
