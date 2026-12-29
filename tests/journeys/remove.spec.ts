import { readFileSync } from 'node:fs';
import { accountOf, db, expect, signIn, test, unique } from './fixtures.ts';

const look = readFileSync(new URL('./files/look.jpg', import.meta.url));

// Remove: a wrong upload goes from the page where the post is made, and an older file goes from
// the library, where the password is asked for beside the button (M-186).
test('a maker removes a wrong upload from the post, and an older one from the library', async ({ open }) => {
  const maker = unique('Akos Maker');
  const page = await open(maker, '/studio/');
  const accountId = await accountOf(maker);
  const statusOf = async (name: string) => (await db.query('SELECT status FROM media_assets WHERE account_id=$1 AND file_name=$2', [accountId, name])).rows[0]?.status;
  const upload = page.locator('input[type=file][aria-label]').first();
  await upload.setInputFiles([
    { name: 'wrong.jpg', mimeType: 'image/jpeg', buffer: look },
    { name: 'right.jpg', mimeType: 'image/jpeg', buffer: look },
  ]);
  await expect(page.getByRole('checkbox', { name: /wrong/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /right/ })).toBeChecked();

  // Changing one's mind leaves everything as it was.
  await page.getByRole('button', { name: 'Delete wrong.jpg' }).click();
  const question = page.getByRole('group', { name: 'Delete wrong.jpg' });
  await question.getByRole('button', { name: 'Keep' }).click();
  await expect(question).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: /wrong/ })).toBeChecked();

  // A new file needs no password, however long ago it was entered.
  await db.query("UPDATE auth_sessions SET provider_auth_time=provider_auth_time-86400 WHERE active_account_id=$1", [accountId]);
  await page.getByRole('button', { name: 'Delete wrong.jpg' }).click();
  await question.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('wrong.jpg was deleted.')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /wrong/ })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: /right/ })).toBeChecked();
  expect(await statusOf('wrong.jpg')).toBe('deleted');

  // Older files do need it, and Delete works once it is entered.
  await db.query("UPDATE media_assets SET created_at=now()-interval '2 days',byte_length=50000000 WHERE account_id=$1 AND file_name='right.jpg'", [accountId]);
  await page.goto('/library/');
  await page.getByRole('button', { name: 'Delete right.jpg' }).click();
  const used = page.getByRole('region', { name: 'Storage' });
  await expect(used).toContainText(/^48 MB of/);
  const older = page.getByRole('group', { name: 'Delete right.jpg' });
  await older.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(older.getByRole('button', { name: 'Confirm it’s you' })).toBeInViewport();
  expect(await statusOf('right.jpg')).not.toBe('deleted');
  const [window] = await Promise.all([page.waitForEvent('popup'), older.getByRole('button', { name: 'Confirm it’s you' }).click()]);
  await window.getByLabel('Who is signing in?').fill(maker);
  await window.getByRole('button', { name: 'Continue' }).click();
  await expect(older.getByText('You’re signed in again.')).toBeVisible();
  await older.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('right.jpg was deleted.')).toBeVisible();
  // Its storage comes back in the meter without a reload (EA-178).
  await expect(used).toContainText(/^0 MB of/);
  expect(await statusOf('right.jpg')).toBe('deleted');
});

// A question left open is not an order: a sign-in alone never deletes a file.
test('a password entered for something else deletes nothing', async ({ open }) => {
  const maker = unique('Akos Maker');
  const page = await open(maker, '/library/');
  const accountId = await accountOf(maker);
  const left = async () => (await db.query("SELECT file_name FROM media_assets WHERE account_id=$1 AND status<>'deleted' ORDER BY 1", [accountId])).rows.map(row => row.file_name);
  await page.locator('input[type=file][aria-label]').first().setInputFiles(['one.jpg', 'two.jpg', 'three.jpg'].map(name => ({ name, mimeType: 'image/jpeg', buffer: look })));
  await expect(page.getByRole('button', { name: 'Delete three.jpg' })).toBeVisible();
  await db.query("UPDATE media_assets SET created_at=now()-interval '2 days' WHERE account_id=$1", [accountId]);
  await db.query('UPDATE auth_sessions SET provider_auth_time=provider_auth_time-86400 WHERE active_account_id=$1', [accountId]);
  const ask = async (name: string) => {
    await page.getByRole('button', { name: 'Delete ' + name }).click();
    const question = page.getByRole('group', { name: 'Delete ' + name });
    await question.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(question.getByRole('button', { name: 'Confirm it’s you' })).toBeVisible();
    return question;
  };
  const one = await ask('one.jpg');
  const two = await ask('two.jpg');
  const [window] = await Promise.all([page.waitForEvent('popup'), two.getByRole('button', { name: 'Confirm it’s you' }).click()]);
  await window.getByLabel('Who is signing in?').fill(maker);
  await window.getByRole('button', { name: 'Continue' }).click();
  // Both questions are asked anew; only the one answered deletes its file.
  await expect(one.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
  await two.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('two.jpg was deleted.')).toBeVisible();
  expect(await left()).toEqual(['one.jpg', 'three.jpg']);

  // The password window is closed again, and later there is a sign-in in another tab for its own reasons.
  await db.query('UPDATE auth_sessions SET provider_auth_time=provider_auth_time-86400 WHERE active_account_id=$1', [accountId]);
  const three = await ask('three.jpg');
  const other = await page.context().newPage();
  const [closed] = await Promise.all([page.waitForEvent('popup'), three.getByRole('button', { name: 'Confirm it’s you' }).click()]);
  // Closed only once it shows, as a person does: Chromium's headless shell gets stuck when a window closes while it still loads.
  await expect(closed.getByLabel('Who is signing in?')).toBeVisible();
  await closed.close();
  await signIn(other, maker);
  await other.close();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(three.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
  expect(await left()).toEqual(['one.jpg', 'three.jpg']);
});
