import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from 'playwright/test';
import { expect, test, unique, type Maker } from './fixtures.ts';

// Access: Matlao without a mouse, without sight of the screen, or with the screen enlarged (M-213).
// These find what a machine can find. Hearing the pages with a real screen reader stays a person's work.
const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

/** Opens a page and waits until nothing on it is still loading. */
async function visit(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('main').getByRole('heading').first()).toBeVisible();
  await expect(page.locator('.ct-loading')).toHaveCount(0);
}

/** The rules of WCAG 2.2 A and AA that can be checked by a program. */
async function expectNoFaults(page: Page, path: string) {
  await page.evaluate(axe);
  const faults = await page.evaluate(async () => {
    const { violations } = await (window as any).axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
      // It counts initials in a round picture and numbers in a badge as words that the name must repeat.
      rules: { 'label-content-name-mismatch': { enabled: false } },
    });
    return violations.map((fault: any) => `${fault.id}: ${fault.nodes.map((node: any) => node.target.join(' ')).join(', ')}`);
  });
  expect(faults, path).toEqual([]);
}

/** Nothing sticks out at the side: at 200% and 400% zoom of a small laptop, and with letters twice the size. */
async function expectToFit(page: Page, path: string) {
  const outside = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const [width, height] of [[640, 400], [320, 256]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(outside, { message: `${path} fits ${width} pixels` }).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  await expect.poll(outside, { message: `${path} fits with text at 200%` }).toBeLessThanOrEqual(0);
}

async function check(page: Page, paths: string[]) {
  for (const path of paths) {
    await visit(page, path);
    await expectNoFaults(page, path);
    await expectToFit(page, path);
  }
}

const post = (maker: Maker) => `/post/?id=${maker.postId}`;

test('a guest’s pages have no known accessibility fault and fit when enlarged', async ({ page, maker }) => {
  await check(page, ['/', '/explore/', post(maker), `/profile/?id=${maker.accountId}`, '/join/', '/help/', '/shop/', '/shop/product/?id=sample-braid-pack']);
});

test('a member’s pages have no known accessibility fault and fit when enlarged', async ({ open, maker }) => {
  const page = await open(unique('Abena Member'));
  await check(page, ['/activity/', '/saved/', '/plans/', '/account/', '/bookings/', '/shop/bag/', '/shop/orders/', `/book/?offering=${maker.serviceId}`]);
});

test('a maker’s pages have no known accessibility fault and fit when enlarged', async ({ open, maker }) => {
  const page = await open(maker.name);
  await check(page, ['/studio/', '/library/', '/offerings/', '/bookings/?tab=setup', '/promote/', '/insights/']);
});

test('a member keeps their place on the keyboard after every press', async ({ open, maker }) => {
  const member = unique('Kofi Member');
  const page = await open(member, post(maker));
  /** The page knows who is there, so a press does what it does for a member. */
  const ready = () => expect(page.getByLabel(new RegExp(`^${member}, account menu`))).toBeVisible();
  const press = async (name: RegExp | string) => {
    const button = page.getByRole('main').getByRole('button', { name }).first();
    await button.focus();
    await page.keyboard.press('Enter');
    return button;
  };

  // The button switches itself off while it works. The focus must still be on it afterwards.
  await ready();
  const like = await press(/^Like /);
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(like).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await expect(like).toBeFocused();

  await page.goto('/shop/');
  await ready();
  await press(/^Add to bag: Amber detangling comb/);
  await expect(page.getByRole('button', { name: /^Add 1 more.*Amber detangling comb/ })).toBeFocused();
  await press(/^Add to bag: Plum satin scrunchie/);
  await expect(page.getByRole('button', { name: /^Add 1 more.*Plum satin scrunchie/ })).toBeFocused();

  // The last photo switches its own arrow off for good: go on to the control beside it.
  await page.goto('/shop/product/?id=sample-braid-pack');
  await ready();
  await press('Next photo');
  await expect(page.getByRole('button', { name: 'Next photo' })).toBeDisabled();
  await expect(page.getByRole('main').locator(':focus')).toHaveCount(1);

  await page.goto('/shop/bag/');
  await ready();
  const more = await press('Add one Amber detangling comb');
  await expect(page.getByText('2 of Amber detangling comb')).toBeAttached();
  await expect(more).toBeFocused();
  // The row has gone with its button: go on beside it, not at the top of the page.
  await press('Remove Amber detangling comb');
  await expect(page.getByRole('link', { name: 'Amber detangling comb' })).toHaveCount(0);
  await expect(page.getByRole('main').locator(':focus')).toHaveCount(1);
  await press('Remove Plum satin scrunchie');
  await expect(page.getByRole('heading', { name: 'Your bag is empty' })).toBeVisible();
  await expect(page.getByRole('main').locator(':focus')).toHaveCount(1);
});

test('tabs and plans work with the arrow keys', async ({ open }) => {
  const page = await open(unique('Esi Member'), '/bookings/');
  await page.getByRole('tab', { name: 'My bookings' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: /^Clients/ })).toBeFocused();
  await expect(page.getByRole('tabpanel', { name: /^Clients/ })).toBeVisible();
  await page.keyboard.press('End');
  await expect(page.getByRole('tabpanel', { name: 'Take bookings' })).toBeVisible();

  await page.goto('/plans/');
  const chosen = page.getByRole('radiogroup', { name: 'Plans' }).getByRole('radio', { checked: true });
  const before = await chosen.textContent();
  await chosen.focus();
  await page.keyboard.press('ArrowRight');
  await expect(chosen).not.toHaveText(before!);
  await expect(chosen).toBeFocused();
});
