import { expect, test, type Page } from 'playwright/test';

// Two ordinary members on staging, made for this look only. Nothing here buys, publishes or writes to
// anyone: it signs in through the real AccessLobby, opens the pages each person needs, and signs out.
const PEOPLE = [
  { who: 'buyer', pages: ['/account/', '/activity/', '/saved/', '/bookings/', '/wallet/', '/plans/', '/shop/bag/', '/shop/orders/'] },
  { who: 'seller', pages: ['/account/', '/studio/', '/library/', '/offerings/', '/bookings/', '/promote/', '/insights/'] },
];

function secret(who: string, what: 'EMAIL' | 'PASSWORD'): string {
  const value = process.env[`STAGING_${who.toUpperCase()}_${what}`];
  if (!value) throw new Error(`STAGING_${who.toUpperCase()}_${what} is empty.`);
  return value;
}

/** Fills in AccessLobby's own form. Its errors are replaced, because Playwright's would repeat what was typed. */
async function signIn(page: Page, who: string) {
  const [email, password] = [secret(who, 'EMAIL'), secret(who, 'PASSWORD')];
  const home = new URL(test.info().project.use.baseURL!).origin;
  await page.goto('/api/auth/login?returnTo=%2Faccount%2F');
  try {
    await page.locator('#username').fill(email);
    await page.locator('#password').fill(password);
    await page.locator('#kc-login').click();
  } catch { throw new Error(`AccessLobby's sign-in form was not as expected (${new URL(page.url()).pathname}).`); }
  try { await page.waitForURL(url => url.origin === home && !url.pathname.startsWith('/api/')); }
  catch { throw new Error(`The ${who} did not come back signed in; stopped at ${new URL(page.url()).hostname}${new URL(page.url()).pathname}.`); }
}

for (const { who, pages } of PEOPLE) test(`the ${who} signs in on staging, opens their pages and signs out`, async ({ page, context }) => {
  const faults: string[] = [];
  let at = '';
  context.on('weberror', () => faults.push(`${at}: page error`));
  context.on('response', answer => { if (answer.status() >= 500) faults.push(`${at}: ${answer.status()} ${new URL(answer.url()).pathname}`); });

  await signIn(page, who);
  // 0 when no answer came. Playwright's own error would print the request with its sign-in cookie.
  const me = () => context.request.get('/api/auth/me').then(answer => answer.status(), () => 0);
  expect(await me(), 'Matlao knows who signed in').toBe(200);

  for (at of pages) await test.step(at, async () => {
    await page.goto(at);
    await expect(page.getByRole('main').getByRole('heading').first()).toBeVisible();
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {}); // Some pages keep asking for news.
    await expect(page.locator('.ct-problem')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'no sideways scroll').toBeLessThanOrEqual(0);
  });

  at = '/account/';
  await page.goto(at);
  await page.getByRole('button', { name: 'Sign out of Matlao' }).click();
  await expect.poll(me, { message: 'signed out' }).toBe(401);
  expect(faults, 'no page error and no server failure on the way').toEqual([]);
});
