import type { Locator } from 'playwright/test';
import { expect, giveRole, test, unique } from './fixtures.ts';

/** Every link and button stands on a line of its own, and the last one can be reached. */
async function expectOneColumn(menu: Locator, last: Locator, where: string) {
  await expect(last).toBeVisible();
  const items = menu.locator('a, button').filter({ visible: true });
  const boxes = await items.evaluateAll(all => all.filter(item => !item.closest('p, nav[aria-label="Matlao policies"]')).map(item => {
    const { top, bottom } = item.getBoundingClientRect();
    return { name: item.textContent, top, bottom };
  }));
  expect(boxes.length, where).toBeGreaterThan(2);
  boxes.slice(1).forEach((box, at) => expect(box.top, `${where}: ${box.name} stands below ${boxes[at].name}`).toBeGreaterThanOrEqual(boxes[at].bottom - 1));
  // Scrolled to its end, the menu itself shows the last item; the page behind it does not move.
  const seen = await last.evaluate(item => {
    for (let box = item.parentElement; box && box !== document.body; box = box.parentElement) if (/auto|scroll/.test(getComputedStyle(box).overflowY)) box.scrollTop = box.scrollHeight;
    const { left, top, width, height } = item.getBoundingClientRect();
    return item.contains(document.elementFromPoint(left + width / 2, top + height - 2));
  });
  expect(seen, `${where}: the last item is in view with nothing over it`).toBe(true);
}

// Owner, 30 December: menus list one thing a line, on every screen.
test('every menu is one column on a phone, a tablet and a laptop, and its last item can be reached', async ({ page, open }) => {
  const name = unique('Esi Staff');
  const staff = await open(name);
  await giveRole(name, 'admin');
  for (const [view, who] of [[page, 'guest'], [staff, 'staff']] as const) {
    for (const [width, height] of [[320, 568], [390, 844], [834, 1112], [1440, 900]] as const) {
      const where = `${who} at ${width}`;
      await view.setViewportSize({ width, height });
      await view.goto('/help/');
      const account = view.getByRole('banner').locator('details');
      await expect(account.getByLabel(who === 'guest' ? /browsing as guest/ : /^Esi Staff.*account menu/)).toBeVisible();
      await account.locator('summary').click();
      await expect(account.getByRole('link', { name: 'People' })).toBeVisible();
      await expectOneColumn(account, who === 'guest' ? account.getByRole('link', { name: 'Privacy', exact: true }) : account.getByRole('button', { name: 'Sign out of all apps' }), `account menu, ${where}`);
      await view.keyboard.press('Escape');
      if (width > 760) continue;
      const more = view.getByRole('button', { name: 'More', exact: true });
      await more.click();
      const sheet = view.locator('#' + await more.getAttribute('aria-controls'));
      await expectOneColumn(sheet, sheet.getByRole('link', { name: 'Help and contact' }), `More, ${where}`);
      await expect(sheet.getByRole('button', { name: 'Install Matlao' }), `More, ${where}`).toBeVisible();
    }
  }
  for (const [width, height] of [[390, 844], [667, 375], [720, 450], [834, 1112]] as const) {
    await staff.setViewportSize({ width, height });
    await staff.goto('/admin/');
    const all = staff.getByRole('navigation', { name: 'Admin' }).getByRole('button', { name: /^Admin/ });
    await all.click();
    const panel = staff.locator('[id="' + await all.getAttribute('aria-controls') + '"]');
    await expectOneColumn(panel, panel.getByRole('link').last(), `staff pages at ${width}`);
  }
});

// The install bar stood over the last cards and buttons of a page (found in staff testing).
test('the install bar is one line and the page ends above it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('matlao:install-looked-around', '1'));
  const bar = page.getByRole('complementary', { name: 'Install Matlao' });
  for (const [width, height, text] of [[320, 568, '100%'], [390, 844, '100%'], [390, 844, '200%'], [834, 1112, '100%'], [1280, 800, '100%']] as const) {
    const where = `${width} with text ${text}`;
    await page.setViewportSize({ width, height });
    await page.goto('/help/');
    await expect(bar, where).toBeVisible();
    await page.evaluate(size => { document.documentElement.style.fontSize = size; }, text);
    if (text === '100%') expect((await bar.boundingBox())!.height, `${where}: one line`).toBeLessThan(66);
    await expect.poll(() => page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const last = [...document.querySelectorAll('main a, main button')].filter(item => item.getClientRects().length).at(-1)!;
      const nav = document.querySelector('.mn-mobile-nav')!, cover = document.querySelector('.mn-install')!.getBoundingClientRect();
      return last.getBoundingClientRect().bottom <= cover.top && (!nav.getClientRects().length || cover.bottom <= nav.getBoundingClientRect().top);
    }), { message: `${where}: the last link stands above the bar, and the bar above the menu` }).toBe(true);
  }
  await page.goto('/shop/');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(bar).toHaveCount(0);
});

// The menu closed itself when the page started, also when somebody had pressed More a moment before.
test('More stays open when it is pressed in the moment the page starts', async ({ page }) => {
  await page.addInitScript(() => {
    // The page stops noting early presses in the moment its own buttons begin to work (EarlyPresses.tsx).
    const stop = document.removeEventListener.bind(document);
    let pressed = false;
    document.removeEventListener = (...given: Parameters<typeof stop>) => {
      stop(...given);
      if (pressed || given[0] !== 'click') return;
      pressed = true;
      queueMicrotask(() => {
        document.querySelector<HTMLButtonElement>('[aria-controls="ct-bottom-sheet"]')!.click();
        document.documentElement.dataset.pressed = 'yes';
      });
    };
  });
  await page.goto('/');
  await expect(page.locator('html[data-pressed="yes"]')).toBeAttached();
  await expect(page.getByLabel('Account menu, browsing as guest')).toBeVisible();
  await expect(page.getByRole('button', { name: 'More', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('link', { name: 'Help and contact' }).last()).toBeVisible();
});

// The account menu opens and the search takes words before any script has come; the start of the page undid both.
test('the account menu stays open and typed words stay when the page starts after them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let start = () => {};
  const started = new Promise<void>(resolve => { start = resolve; });
  await page.route('**/_next/static/**/*.js', async route => { await started; await route.continue(); });
  await page.goto('/explore/?q=braids', { waitUntil: 'commit' });
  const search = page.getByRole('banner').getByRole('searchbox');
  await search.fill('locs in Osu');
  const menu = page.getByRole('banner').locator('details');
  await menu.locator('summary').click();
  await expect(menu).toHaveAttribute('open', '');
  start();
  // Only the running page knows that nobody is signed in.
  await expect(page.getByLabel('Account menu, browsing as guest')).toBeVisible();
  await expect(menu.getByRole('link', { name: 'People' })).toBeVisible();
  await expect(search).toHaveValue('locs in Osu');

  // On the way to another page the menu still closes and the search is empty again.
  await menu.getByRole('link', { name: 'People' }).click();
  await expect(page).toHaveURL(/\/people\//);
  await expect(menu).not.toHaveAttribute('open', '');
  await expect(search).toHaveValue('');

  // An address with a search in it still shows its words.
  await page.goto('/explore/?q=braids');
  await expect(search).toHaveValue('braids');
});
