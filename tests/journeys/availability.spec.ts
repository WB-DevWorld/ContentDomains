import type { Browser, BrowserContextOptions, Page } from 'playwright/test';
import { expect, giveRole, settled, signIn, test, unique } from './fixtures.ts';

// Availability: an admin hides the Shop from one country, and there it is as if Matlao never had one (M-218).
// The other journeys run at the same time without a country, so this one never uses the master switch.
const from = async (browser: Browser, options: BrowserContextOptions, country: string): Promise<Page> =>
  (await browser.newContext({ ...options, extraHTTPHeaders: { 'cf-ipcountry': country } })).newPage();

/** Nothing on this page leads to the Shop or speaks of it. */
async function expectNoShop(page: Page) {
  await settled(page);
  await expect(page.locator('html'), page.url()).toHaveAttribute('data-shop', 'off');
  await expect(page.locator('a[href^="/shop"]:visible'), page.url()).toHaveCount(0);
  expect(await page.locator('body').innerText(), page.url()).not.toMatch(/\bshop\b|\byour orders\b|\bbag\b/i);
}

test('the Shop disappears for one country at once, stays for the others, and comes back whole', async ({ browser, contextOptions, open }) => {
  const [boss, buyer] = [unique('Adwoa Admin'), unique('Chidi Buyer')];
  const desk = await open(boss);
  await giveRole(boss, 'admin');
  const lagos = await from(browser, contextOptions, 'NG');
  const accra = await from(browser, contextOptions, 'GH');
  await signIn(lagos, buyer, '/shop/');
  await expect(lagos.getByRole('link', { name: /amber detangling comb/i }).first()).toBeVisible();

  const turn = async (on: boolean) => {
    await desk.goto('/admin/shop/availability/');
    await desk.getByRole('searchbox', { name: 'Find a country' }).fill('niger');
    const nigeria = desk.getByRole('switch', { name: 'Nigeria', exact: true });
    await expect(nigeria).toHaveAttribute('aria-checked', String(!on));
    await nigeria.click();
    await desk.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(desk.getByRole('region', { name: 'Now' })).toContainText(on ? 'The Shop is on in every country' : 'The Shop is hidden in Nigeria');
  };
  await turn(false);
  // The setting is kept for up to five seconds for the menus; the addresses close at once.
  expect((await lagos.request.get('/api/shop')).status()).toBe(404);
  await lagos.waitForTimeout(5_500);

  for (const path of ['/', '/explore/', '/people/', '/me/', '/account/', '/wallet/', '/activity/', '/help/']) { await lagos.goto(path); await expectNoShop(lagos); }
  for (const path of ['/shop/', '/SHOP/', '/Shop', '/shop/bag/', '/shop/orders/', '/shop/product/?id=sample-comb']) {
    const answer = (await lagos.goto(path))!;
    expect(answer.status(), path).toBe(404);
    expect(answer.headers()['cache-control'], path + ' may not be kept for another country').toContain('no-store');
    await expectNoShop(lagos);
    await expect(lagos).toHaveTitle('Page not available | Matlao');
  }
  for (const path of ['/api/shop', '/api/shop/bag', '/api/shop/saves', '/api/shop/products/sample-comb']) expect((await lagos.request.get(path)).status(), path).toBe(404);

  expect((await accra.goto('/shop/'))!.status()).toBe(200);
  await expect(accra.getByRole('link', { name: /amber detangling comb/i }).first()).toBeVisible();

  await turn(true);
  await lagos.waitForTimeout(5_500);
  await lagos.goto('/shop/');
  await expect(lagos.getByRole('link', { name: /amber detangling comb/i }).first()).toBeVisible();
  for (const page of [lagos, accra]) await page.context().close();
});
