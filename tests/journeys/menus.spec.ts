import type { Locator } from 'playwright/test';
import { expect, giveRole, test, unique } from './fixtures.ts';

/** Every link and button stands on a line of its own, and the last one can be reached. */
async function expectOneColumn(menu: Locator, last: Locator, where: string) {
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
