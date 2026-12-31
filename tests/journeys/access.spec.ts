import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from 'playwright/test';
import { confirmIdentity, db, expect, giveRole, settled, test, unique, type Maker } from './fixtures.ts';

// Access: Matlao without a mouse, without sight of the screen, or with the screen enlarged (M-213).
// These find what a machine can find. Hearing the pages with a real screen reader stays a person's work.
const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

/** Opens a page and waits until nothing on it is still loading. */
async function visit(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('main').getByRole('heading').first()).toBeVisible();
  await expect(page.locator('.ct-loading')).toHaveCount(0);
  await settled(page);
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
  await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  for (const width of [390, 834, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(outside, { message: `${path} fits ${width} pixels with text at 200%` }).toBeLessThanOrEqual(0);
  }
}

async function check(page: Page, paths: string[]) {
  for (const path of paths) {
    await visit(page, path);
    await expectNoFaults(page, path);
    await expectToFit(page, path);
  }
}

/** The page knows who is there, so a press does what it does for a member. */
const known = (page: Page, person: string) => expect(page.getByLabel(new RegExp(`^${person}, account menu`))).toBeVisible();

const post = (maker: Maker) => `/post/?id=${maker.postId}`;

test('a guest’s pages have no known accessibility fault and fit when enlarged', async ({ page, maker }) => {
  // The widest a maker gets: a long handle without a space, and the label of an account that staff run.
  const handle = 'knotless_braids_osu_' + maker.accountId.slice(0, 8);
  await db.query('UPDATE accounts SET handle=$2, managed=true WHERE id=$1', [maker.accountId, handle]);
  await check(page, ['/', '/explore/', `/explore/?q=${handle}`, post(maker), `/profile/?id=${maker.accountId}`, '/join/', '/help/', '/shop/', '/shop/product/?id=sample-braid-pack']);
  // At normal size the label stays on one line beside the name, on a tablet and a laptop too.
  for (const [width, height] of [[390, 844], [834, 1112], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await visit(page, '/explore/');
    const label = page.locator('.ct-ex-credit .ct-curated-badge').first();
    await expect(label).toBeVisible();
    expect((await label.boundingBox())!.height, `the label at ${width} pixels`).toBeLessThan(26);
  }
});

test('a member’s pages have no known accessibility fault and fit when enlarged', async ({ open, maker }) => {
  const page = await open(unique('Abena Member'));
  // At normal size a member's full top bar stays on one row; only enlarged letters give it a second.
  for (const width of [834, 1171, 1241, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await visit(page, '/activity/');
    expect((await page.locator('.mn-masthead').boundingBox())!.height, `the top bar at ${width} pixels`).toBeLessThan(80);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `fits ${width} pixels`).toBeLessThanOrEqual(0);
  }
  await check(page, ['/activity/', '/saved/', '/plans/', '/account/', '/bookings/', '/shop/bag/', '/shop/orders/', `/book/?offering=${maker.serviceId}`]);
});

test('a maker’s pages have no known accessibility fault and fit when enlarged', async ({ open, maker }) => {
  const page = await open(maker.name);
  await check(page, ['/studio/', '/library/', '/offerings/', '/bookings/?tab=setup', '/promote/', '/insights/']);
});

test('a member keeps their place on the keyboard after every press', async ({ open, maker }) => {
  const member = unique('Kofi Member');
  const page = await open(member, post(maker));
  const ready = async () => { await known(page, member); await settled(page); };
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
  await expect(like, 'the like is saved and the button works again').toBeEnabled();
  // The focus comes back about 30 ms after the button does. A press in between, which only a machine manages, is lost.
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

test('a slow answer brings the keyboard back to the button that was pressed', async ({ open, maker }) => {
  const member = unique('Yaw Member');
  const page = await open(member, post(maker));
  await known(page, member);
  await settled(page);
  let answer = () => {};
  const held = new Promise<void>(resolve => { answer = resolve; });
  await page.route(`**/api/posts/${maker.postId}/like*`, async route => { await held; await route.continue(); });
  const like = page.getByRole('main').getByRole('button', { name: /^Like / }).first();
  await like.focus();
  await page.keyboard.press('Enter');
  await expect(like).toBeDisabled();
  // Longer than the keeper waits before it stops beside a button that stays off.
  await expect(page.locator('[data-kept-place]')).toBeFocused({ timeout: 10_000 });
  await page.keyboard.press('Enter');
  expect(new URL(page.url()).hash).toBe('');
  answer();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(like).toBeFocused();
});

test('a question before something is removed is never answered by the same key', async ({ open, maker }) => {
  const member = unique('Efua Member');
  const page = await open(member, post(maker));
  await known(page, member);
  const main = page.getByRole('main');
  await main.getByRole('textbox', { name: /comment/i }).first().fill('Which braiding hair is this?');
  await main.getByRole('button', { name: 'Post comment' }).click();
  const remove = main.getByRole('button', { name: /^Remove your comment/ });
  await expect(remove).toBeVisible();
  let removals = 0;
  page.on('request', request => { if (request.method() === 'DELETE') removals += 1; });

  // The key is held down: the browser repeats it while the question opens.
  await remove.focus();
  await page.keyboard.down('Enter');
  const question = main.getByRole('group', { name: 'Remove your comment' });
  await expect(question).toBeFocused();
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await page.keyboard.press('Enter');
  await expect(question).toBeFocused();
  expect(removals).toBe(0);

  // Keeping it closes the question and stops beside the button that asked it.
  await question.getByRole('button', { name: 'Keep it' }).focus();
  await page.keyboard.press('Enter');
  await expect(remove).toBeVisible();
  await expect(main.locator('[data-kept-place]:focus')).toContainText('Remove your comment');
  await remove.focus();
  await page.keyboard.press('Enter');
  await expect(question).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(question.getByRole('button', { name: 'Remove', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  // Matlao then asks who it is (M-219). The key that chose "Remove" does not answer that either.
  await expect(page.getByRole('heading', { name: 'Confirm it’s you to delete this' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Confirm it’s you to delete this' })).toBeFocused();
  await expect(main.getByText('Which braiding hair is this?')).toHaveCount(1);
  expect(removals).toBe(1);
  // The page reads itself again after the sign-in; here that answer is older than the deletion and comes after it.
  await page.route('**/api/posts/*/page', async route => { const response = await route.fetch(); await new Promise(done => setTimeout(done, 2000)); await route.fulfill({ response }); }, { times: 1 });
  await confirmIdentity(page, member);
  await expect(main.getByText('Which braiding hair is this?')).toHaveCount(0);
  await expect(main.getByText('Deleted by its author.')).toBeVisible();
  expect(removals).toBe(2);
});

test('a deletion that fails after the person confirmed says so in the same window (M-219)', async ({ open, maker }) => {
  const member = unique('Ama Member');
  const page = await open(member, post(maker));
  await known(page, member);
  const main = page.getByRole('main');
  await main.getByRole('textbox', { name: /comment/i }).first().fill('How long did this take?');
  await main.getByRole('button', { name: 'Post comment' }).click();
  await main.getByRole('button', { name: /^Remove your comment/ }).click();
  await main.getByRole('button', { name: 'Remove', exact: true }).click();
  const question = page.getByRole('dialog');
  const [window] = await Promise.all([page.waitForEvent('popup'), question.getByRole('button', { name: 'Confirm it’s you' }).click()]);
  await window.getByLabel('Who is signing in?').fill(member);
  await window.getByRole('button', { name: 'Continue' }).click();
  await page.route('**/api/comments/*', route => route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":"rate_limited","message":"Please wait."}' }));
  await question.getByRole('button', { name: 'Delete now' }).click();
  await expect(question.getByRole('heading', { name: 'That didn’t work' })).toBeVisible();
  await expect(question.getByRole('alert')).toContainText('You’re doing that a lot');
  await question.getByRole('button', { name: 'Close' }).click();
  await expect(question).toHaveCount(0);
  await expect(main.getByText('How long did this take?')).toBeVisible();
});

test('a refused order is not sent again by the next key', async ({ open }) => {
  const member = unique('Kwesi Buyer');
  const page = await open(member, '/shop/');
  await known(page, member);
  await page.getByRole('main').getByRole('button', { name: /^Add to bag: Amber detangling comb/ }).first().click();
  await expect(page.getByRole('button', { name: /^Add 1 more.*Amber detangling comb/ }).first()).toBeEnabled();
  let sent = 0;
  await page.route('**/api/shop/checkout', route => { sent += 1; return route.fulfill({ status: 409, json: { message: 'The total is now GHS 250.00. Nothing was charged.' } }); });
  await page.goto('/shop/bag/');
  await page.getByRole('button', { name: 'Check out' }).click();
  await page.getByLabel('Delivery area').fill('Osu');
  await page.getByRole('checkbox', { name: /I understand the separate delivery quote/ }).check();
  const pay = page.getByRole('button', { name: 'Simulate payment' });
  await pay.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('The total is now GHS 250.00')).toBeVisible();
  // The price stands beside the button, not in its words, so only the button's kind can keep it safe.
  await expect(page.locator('[data-kept-place]')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press(' ');
  await expect(pay).toBeEnabled();
  expect(sent).toBe(1);
});

test('a price that changed is read before anything can be paid', async ({ open }) => {
  const page = await open(unique('Adwoa Sponsor'));
  await page.route('**/api/wallet', async route => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, json: { ...await answer.json(), balanceMinor: 90_000 } });
  });
  // The offers are made up here: the price rises between looking and paying.
  let priceMinor = 1000;
  let tries = 0;
  await page.route('**/api/ads/sponsorships**', route => {
    if (route.request().url().includes('/quote')) {
      return route.fulfill({ json: { spot: { label: 'Braids' }, days: [], forecastViews: 1000, priceMinor, perThousandMinor: 100, problems: [], reach: { basis: 'none', viewsPerDay: 0 }, currency: 'GHS', checkout: { reason: null, simulated: true } } });
    }
    if (route.request().method() === 'POST') { tries += 1; return route.fulfill({ status: 409, json: { message: 'The price has just changed. Nothing was charged.' } }); }
    return route.fulfill({ json: { sponsorships: [] } });
  });
  await page.goto('/promote/sponsor/');
  await page.getByRole('button', { name: 'See the price' }).click();
  await page.getByRole('button', { name: /^Book and pay GHS 10/ }).focus();
  priceMinor = 25_000;
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'The price has just changed' })).toBeFocused();
  await expect(page.getByRole('button', { name: /^Book and pay GHS 250/ })).toBeEnabled();
  const before = tries;
  await page.keyboard.press('Enter');
  await page.keyboard.press(' ');
  await expect(page.getByRole('button', { name: /^Book and pay GHS 250/ })).toBeEnabled();
  expect(tries).toBe(before);
});

test('the keyboard never lands on the button of a row that has just arrived', async ({ open }) => {
  const staff = unique('Staff Reader');
  await (await open(staff)).context().close();
  await giveRole(staff, 'admin');
  const page = await open(staff);
  const request = (id: string, name: string) => ({ id, kind: 'member_plan', status: 'pending', account: { id, displayName: name, plan: 'Free' }, change: { plan: 'Ultra' }, requestedBy: 'A colleague', requestedById: 'colleague', requestedAt: new Date().toISOString(), reason: 'Journey' });
  let pending = [request('first', 'Ama First')];
  const approved: string[] = [];
  // The list is made up here; the page and the staff rights are the real ones.
  await page.route('**/api/admin/requests**', async route => {
    const [, id] = new URL(route.request().url()).pathname.match(/requests\/([^/]+)\/approve/) ?? [];
    if (!id) return route.fulfill({ json: { pending, decided: [], me: 'me', canDecide: true, onlyAdmin: false } });
    approved.push(id);
    pending = [request('second', 'Kojo Second')];
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/admin/requests/');
  await page.getByRole('button', { name: 'Approve' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Kojo Second')).toBeVisible();
  await expect(page.getByRole('main').locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Approve' })).toBeEnabled();
  expect(approved).toEqual(['first']);
});

test('a link to another product or to the comments leads the keyboard there', async ({ page, open, maker }) => {
  for (const id of ['sample-comb', 'sample-scrunchie']) await visit(page, `/shop/product/?id=${id}`);
  const seen = page.getByRole('main').getByRole('region', { name: 'Recently viewed' });
  await seen.getByRole('link').first().focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/id=sample-comb/);
  await expect(page.locator('#content')).toBeFocused();
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeInViewport();

  const member = unique('Akua Member');
  const feed = await open(member, `/profile/?id=${maker.accountId}`);
  await known(feed, member);
  await feed.goto('/');
  await known(feed, member);
  await feed.getByRole('link', { name: /^Open comments on/ }).first().focus();
  await feed.keyboard.press('Enter');
  await expect(feed).toHaveURL(/#comments$/);
  await expect(feed.locator('#comments')).toBeFocused();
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
  // The folded plans are passed over: the last card in sight, then round to the first.
  await page.keyboard.press('End');
  await expect(chosen).toHaveAccessibleName(/^Max/);
  await expect(chosen).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(chosen).toHaveAccessibleName(/^Basic/);
  await expect(chosen).toBeFocused();
});
