import { readFileSync } from 'node:fs';
import { accountOf, db, expect, test, unique } from './fixtures.ts';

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

  // Older files do need it, and the deletion finishes by itself once it is entered.
  await db.query("UPDATE media_assets SET created_at=now()-interval '2 days' WHERE account_id=$1 AND file_name='right.jpg'", [accountId]);
  await page.goto('/library/');
  await page.getByRole('button', { name: 'Delete right.jpg' }).click();
  const older = page.getByRole('group', { name: 'Delete right.jpg' });
  await older.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(older.getByRole('button', { name: 'Enter password' })).toBeInViewport();
  expect(await statusOf('right.jpg')).not.toBe('deleted');
  const [window] = await Promise.all([page.waitForEvent('popup'), older.getByRole('button', { name: 'Enter password' }).click()]);
  await window.getByLabel('Who is signing in?').fill(maker);
  await window.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('right.jpg was deleted.')).toBeVisible();
  expect(await statusOf('right.jpg')).toBe('deleted');
});
