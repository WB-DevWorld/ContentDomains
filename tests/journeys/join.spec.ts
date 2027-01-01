import { accountOf, db, expect, test, unique } from './fixtures.ts';

const answer = async (page: import('playwright/test').Page, person: string) => {
  await page.getByLabel('Who is signing in?').fill(person);
  await page.getByRole('button', { name: 'Continue' }).click();
};
const confirmedAt = async (person: string) => (await db.query('SELECT age_confirmed_at FROM identities WHERE account_id=$1', [await accountOf(person)])).rows[0].age_confirmed_at;
const known = async (person: string) => (await db.query('SELECT 1 FROM identities WHERE display_name=$1', [person])).rows.length;

// Nobody gets a profile without saying that they are 18 or older, whichever way they come in (M-238).
test('a visitor creates an account, says they are 18 or older, and lands on the page they came from', async ({ page }) => {
  const person = unique('Abena New');
  await page.goto('/plans/');
  await page.getByRole('main').getByRole('link', { name: 'Create an account' }).first().click();
  await expect(page).toHaveURL(/\/join\/\?.*next=%2Fplans%2F/);
  const box = page.getByRole('checkbox', { name: 'I am 18 or older' });
  await expect(box).not.toBeChecked();
  await page.getByRole('button', { name: 'Create an account' }).click();
  await expect(page.getByText('Tick the box if you are.')).toBeVisible();
  await expect(box).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByText('Tick the box if you are.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await answer(page, person);
  await page.waitForURL('**/plans/');
  expect(Date.now() - new Date(await confirmedAt(person)).getTime()).toBeLessThan(120_000);
});

test('somebody new who presses Sign in is asked before a profile is made, and a member is never asked again', async ({ page, browser, contextOptions }) => {
  const person = unique('Kojo New');
  // An address that already holds the answer is not the person's own answer.
  await page.goto('/api/auth/login?returnTo=%2Fplans%2F&adult=1');
  await answer(page, person);
  await expect(page.getByRole('heading', { name: 'One more step to join.' })).toBeVisible();
  expect(await known(person)).toBe(0);
  await page.getByRole('checkbox', { name: 'I am 18 or older' }).check();
  await page.getByRole('button', { name: 'Finish joining' }).click();
  await answer(page, person);
  await page.waitForURL('**/plans/');
  const first = await confirmedAt(person);
  expect(first).not.toBeNull();

  const other = await browser.newContext(contextOptions);
  const phone = await other.newPage();
  await phone.goto('/api/auth/login?returnTo=%2Fplans%2F');
  await answer(phone, person);
  await phone.waitForURL('**/plans/');
  expect(await confirmedAt(person)).toEqual(first);
  await other.close();
});

// Somebody who comes back after their account was deleted needs no code and no open country, only the answer.
for (const rule of [{ inviteOnly: true, closed: false }, { inviteOnly: true, closed: true }]) {
  test(`the last step asks for nothing but the answer while joining is ${rule.closed ? 'closed' : 'by invitation'}`, async ({ page }) => {
    await page.route('**/api/signup-mode', route => route.fulfill({ json: rule }));
    const read = page.waitForResponse('**/api/signup-mode');
    await page.goto('/join/?age=1');
    await read;
    await expect(page.getByLabel('Invite code')).toHaveCount(0);
    await page.getByRole('checkbox', { name: 'I am 18 or older' }).check();
    await page.getByRole('button', { name: 'Finish joining' }).click();
    await expect(page.getByLabel('Who is signing in?')).toBeVisible();
  });
}

test('the box ticked and the form sent before the page’s scripts arrived lose nothing', async ({ page }) => {
  let hold = true;
  const waiting: (() => void)[] = [];
  await page.route('**/_next/static/**/*.js*', async route => { if (hold) await new Promise<void>(done => waiting.push(done)); await route.continue().catch(() => {}); });
  await page.goto('/join/?age=1&code=ABCDEFGHJK&next=%2Fplans%2F', { waitUntil: 'commit' });
  const box = page.getByRole('checkbox', { name: 'I am 18 or older' });
  await box.check();
  await page.getByRole('button', { name: 'Finish joining' }).click();
  await expect(page).toHaveURL(/\/join\/\?age=1&code=ABCDEFGHJK&next=%2Fplans%2F$/);
  await expect(box).not.toBeChecked();
  await box.check();
  hold = false;
  waiting.forEach(done => done());
  // Ticked before the scripts, sent after them.
  await page.waitForLoadState('load');
  await page.waitForFunction(() => Object.keys(document.querySelector('.ct-join form')!).some(key => key.startsWith('__reactProps')));
  await expect(box).toBeChecked();
  await page.getByRole('button', { name: 'Finish joining' }).click();
  await expect(page.getByLabel('Who is signing in?')).toBeVisible();
});
