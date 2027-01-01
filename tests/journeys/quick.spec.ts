import { randomBytes } from 'node:crypto';
import { anotherLook, db, expect, expectPhoto, test, unique } from './fixtures.ts';

// M-229: on a slow phone the page is there before its scripts and whole style sheets are.
test('a visitor sees a page and its photo before the scripts arrive, and then it works', async ({ page, maker }) => {
  let arrive = () => {};
  const arrived = new Promise<void>(resolve => { arrive = resolve; });
  let held = 0;
  await page.route(/\/_next\/static\/.*\.(js|css)$/, async route => { held += 1; await arrived; await route.continue().catch(() => {}); });

  const answer = await page.goto('/post/?id=' + maker.postId, { waitUntil: 'commit' });
  expect(answer!.headers()['cache-control'], 'nobody on the way keeps the page').toContain('no-store');
  await expect(page.getByRole('heading', { name: maker.title, level: 1 })).toBeVisible();
  await expectPhoto(page.getByRole('img', { name: 'Knotless braids from the back' }).first());
  // The phone's menu is fixed to the lower edge only with its styles.
  const menu = page.getByRole('navigation', { name: 'Mobile navigation' });
  expect(await menu.evaluate(element => getComputedStyle(element).position)).toBe('fixed');
  await expect(page.locator('#first-styles'), 'the styles came inside the page').toHaveCount(1);
  await expect.poll(() => held, 'the scripts were asked for after the photo').toBeGreaterThan(5);

  arrive();
  await menu.getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('link', { name: 'Help and contact' }).filter({ visible: true }).first()).toBeVisible();
  // One copy of each sheet, and the photos that waited are back in their place.
  const after = await page.evaluate(() => {
    const sheets = [...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].map(link => link.href);
    return { twice: sheets.length - new Set(sheets).size, waiting: document.querySelectorAll('#first-wait').length };
  });
  expect(after).toEqual({ twice: 0, waiting: 0 });
});

test('a visitor reads a public collection before the scripts arrive; one behind a private link stays out of the page', async ({ page, maker }) => {
  const { rows } = await db.query('SELECT c.id, c.name FROM collections c JOIN posts p ON p.collection_id=c.id WHERE p.id=$1', [maker.postId]);
  const address = '/collection/?id=' + rows[0].id;
  await page.route(/\/_next\/static\/.*\.js$/, () => { /* they never arrive */ });
  await page.goto(address, { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { name: rows[0].name, level: 1 })).toBeVisible();
  await expectPhoto(page.getByRole('main').locator('img[fetchpriority=high]').first());

  const key = randomBytes(24).toString('base64url');
  await db.query("UPDATE collections SET visibility='link', link_token=$2 WHERE id=$1", [rows[0].id, key]);
  for (const closed of [address, address + '&key=' + key]) expect(await (await page.request.get(closed)).text()).not.toContain(rows[0].name);
});

test('photos further down wait for the scripts, but not when somebody scrolls', async ({ page, maker }) => {
  for (let i = 0; i < 8; i++) await anotherLook(maker);
  await page.route(/\/_next\/static\/.*\.js$/, () => { /* they never arrive */ });
  await page.goto('/explore/', { waitUntil: 'commit' });
  const lazy = page.getByRole('main').locator('img[loading=lazy]');
  await expectPhoto(page.getByRole('main').locator('img[fetchpriority=high]').first());
  expect(await lazy.first().evaluate((photo: HTMLImageElement) => photo.complete && photo.naturalWidth > 0)).toBe(false);
  await page.evaluate(() => scrollBy(0, 300));
  await expect(lazy.first()).toBeVisible();
  await expect.poll(() => lazy.first().evaluate((photo: HTMLImageElement) => photo.naturalWidth)).toBeGreaterThan(0);
});

// M-229: the page is there early, so people press before it works. Nothing they pressed is lost.
test('what somebody presses before the scripts arrive is done in order', async ({ page }) => {
  let arrive = () => {};
  const arrived = new Promise<void>(resolve => { arrive = resolve; });
  await page.route(/\/_next\/static\/.*\.js$/, async route => { await arrived; await route.continue().catch(() => {}); });
  await page.goto('/shop/product/?id=sample-comb', { waitUntil: 'commit' });
  await page.getByRole('button', { name: 'One more' }).click();
  await page.getByRole('button', { name: /^Add to bag/ }).first().click();
  await page.getByRole('heading', { level: 1 }).click();
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  arrive();
  await expect(page.getByRole('link', { name: 'Bag, 2 items' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'In Compare' })).toBeVisible();
});

test('a press made while the page still asks who is there comes after the earlier ones, and pressing again adds nothing twice', async ({ page }) => {
  let arrive = () => {}, answer = () => {};
  const [arrived, answered] = [new Promise<void>(resolve => { arrive = resolve; }), new Promise<void>(resolve => { answer = resolve; })];
  await page.route(/\/_next\/static\/.*\.js$/, async route => { await arrived; await route.continue().catch(() => {}); });
  await page.route('**/api/auth/me', async route => { await answered; await route.continue().catch(() => {}); });
  await page.goto('/shop/product/?id=sample-comb', { waitUntil: 'commit' });
  await page.getByRole('button', { name: 'One more' }).click();
  await page.getByRole('button', { name: /^Add to bag/ }).first().click();
  arrive();
  await page.waitForFunction(() => [...document.querySelectorAll('main button')].some(button => Object.keys(button).some(key => key.startsWith('__reactProps'))));
  await page.getByRole('button', { name: /^Add to bag/ }).first().click();
  await expect(page.getByRole('link', { name: 'Bag, 2 items' }).first(), 'without waiting for that answer').toBeVisible();
  const known = page.waitForResponse('**/api/auth/me');
  answer();
  await known;
  await page.waitForTimeout(300); // Longer than an early press waits once that is known.
  await expect(page.getByRole('link', { name: 'Bag, 2 items' }).first()).toBeVisible();
});

test('a visitor’s bag shows what is in it without asking again', async ({ page }) => {
  await page.goto('/shop/');
  await page.getByRole('main').getByRole('button', { name: /^Add to bag/ }).first().click();
  await expect(page.getByRole('link', { name: 'Bag, 1 item' }).first()).toBeVisible();
  const reads: string[] = [];
  page.on('request', request => { const { pathname } = new URL(request.url()); if (pathname === '/api/shop') reads.push(pathname); });
  await page.goto('/shop/bag/');
  await expect(page.getByRole('main').getByText('1 item', { exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: /^Remove one / })).toBeVisible();
  expect(reads, 'the products came with the page').toEqual([]);
});

test('a member’s page asks for its answers as it opens, each of them once', async ({ open, maker }) => {
  const page = await open(unique('Quick Member'));
  const reads: string[] = [];
  // Only what this page asks for: the one before may still be reading while it closes.
  page.on('request', request => { const { pathname } = new URL(request.url()); if (pathname.startsWith('/api/') && request.headers().referer?.includes('/looks/')) reads.push(pathname); });
  await page.route(/\/_next\/static\/.*\.js$/, async route => { await new Promise(resolve => setTimeout(resolve, 800)); await route.continue().catch(() => {}); });
  await page.goto('/post/?id=' + maker.postId, { waitUntil: 'commit' });
  const early = ['/api/auth/me', `/api/posts/${maker.postId}/page`];
  await expect.poll(() => reads.slice(0, 2), 'before any script').toEqual(early);
  await expect(page.getByRole('heading', { name: maker.title, level: 1 })).toBeVisible();
  expect(early.map(path => reads.filter(read => read === path).length)).toEqual([1, 1]);
});
