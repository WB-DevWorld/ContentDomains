import { ORIGIN } from './stack/ports.mjs';
import { accountOf, db, expect, signIn, test, unique } from './fixtures.ts';

// Two-step sign-in is set up at AccessLobby in the same tab, and the person comes back to their page (M-225).
test('a member turns on two-step sign-in and comes back to the page they were on', async ({ page }) => {
  const person = unique('Akosua');
  await signIn(page, person, '/account/');
  const reminder = page.getByRole('region', { name: 'Two-step sign-in' });
  const setUp = async (who: string, answer: string) => {
    await page.getByLabel('Who is signing in?').fill(who);
    await page.getByRole('button', { name: answer }).click();
    await page.waitForURL(url => url.origin === ORIGIN && url.pathname === '/account/' && !url.search);
  };
  const tabs = page.context().pages().length;

  await reminder.getByRole('button', { name: 'Turn it on' }).click();
  await setUp(person, 'Cancel');
  // Leaving it undone changes nothing: still signed in, still offered.
  await expect(reminder).toContainText('Protect your account');

  await reminder.getByRole('button', { name: 'Turn it on' }).click();
  await setUp(unique('Somebody else'), 'Turn on two-step sign-in');
  await expect(reminder).toContainText('nothing changed for your account here');

  await reminder.getByRole('button', { name: 'Try again' }).click();
  await setUp(person, 'Turn on two-step sign-in');
  await expect(reminder.getByRole('status')).toHaveText('Two-step sign-in is on. We’ll ask for a code the next time you sign in.');
  await expect(page.getByLabel(new RegExp(`^${person}, account menu`))).toBeVisible();
  expect(page.context().pages()).toHaveLength(tabs);
  const { rows } = await db.query('SELECT two_step_set_at FROM identities WHERE account_id=$1', [await accountOf(person)]);
  expect(rows[0].two_step_set_at).not.toBeNull();

  await reminder.getByRole('button', { name: 'Close' }).click();
  await page.goto('/?two_step=on');
  await expect(page.getByLabel(new RegExp(`^${person}, account menu`))).toBeVisible();
  await page.goto('/account/');
  await expect(page.getByLabel(new RegExp(`^${person}, account menu`))).toBeVisible();
  await expect(reminder).toHaveCount(0);
});
