import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { accountOf, confirmIdentity, db, expect, giveRole, signIn, test, unique } from './fixtures.ts';

const look = readFileSync(new URL('./files/look.jpg', import.meta.url));

// Remove: a wrong upload goes from the page where the post is made, and an older file goes from
// the library, where the maker first confirms it is them (M-186, M-219).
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

  // A new file, never on a post, asks nothing.
  await page.getByRole('button', { name: 'Delete wrong.jpg' }).click();
  await question.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('wrong.jpg was deleted.')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /wrong/ })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: /right/ })).toBeChecked();
  expect(await statusOf('wrong.jpg')).toBe('deleted');

  // Older files do ask, however lately the maker signed in, and nothing goes until the last press.
  await db.query("UPDATE media_assets SET created_at=now()-interval '2 days',byte_length=50000000 WHERE account_id=$1 AND file_name='right.jpg'", [accountId]);
  await page.goto('/library/');
  await page.getByRole('button', { name: 'Delete right.jpg' }).click();
  const used = page.getByRole('region', { name: 'Storage' });
  await expect(used).toContainText(/^48 MB of/);
  const older = page.getByRole('group', { name: 'Delete right.jpg' });
  await older.getByRole('button', { name: 'Delete', exact: true }).click();
  const asked = page.getByRole('dialog', { name: 'Confirm it’s you to delete this' });
  await expect(asked.getByText('Did you know?')).toBeVisible();
  await asked.getByRole('button', { name: 'Keep it' }).click();
  await expect(older.getByRole('alert')).toHaveText('Nothing was deleted.');
  expect(await statusOf('right.jpg')).not.toBe('deleted');
  await older.getByRole('button', { name: 'Delete', exact: true }).click();
  await confirmIdentity(page, maker);
  await expect(page.getByText('right.jpg was deleted.')).toBeVisible();
  // Its storage comes back in the meter without a reload (EA-178).
  await expect(used).toContainText(/^0 MB of/);
  expect(await statusOf('right.jpg')).toBe('deleted');
});

// A question left open is not an order: a sign-in alone never deletes a file, and one made for something else does not count.
test('a sign-in made for something else deletes nothing', async ({ open }) => {
  const maker = unique('Akos Maker');
  const page = await open(maker, '/library/');
  const accountId = await accountOf(maker);
  const left = async () => (await db.query("SELECT file_name FROM media_assets WHERE account_id=$1 AND status<>'deleted' ORDER BY 1", [accountId])).rows.map(row => row.file_name);
  await page.locator('input[type=file][aria-label]').first().setInputFiles(['one.jpg', 'two.jpg'].map(name => ({ name, mimeType: 'image/jpeg', buffer: look })));
  await expect(page.getByRole('button', { name: 'Delete two.jpg' })).toBeVisible();
  await db.query("UPDATE media_assets SET created_at=now()-interval '2 days' WHERE account_id=$1", [accountId]);
  const ask = async (name: string) => {
    await page.getByRole('button', { name: 'Delete ' + name }).click();
    await page.getByRole('group', { name: 'Delete ' + name }).getByRole('button', { name: 'Delete', exact: true }).click();
  };
  await ask('one.jpg');
  await expect(page.getByRole('dialog', { name: 'Confirm it’s you to delete this' })).toBeVisible();
  const other = await page.context().newPage();
  await signIn(other, maker);
  await other.close();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.getByRole('dialog').getByRole('button', { name: 'Delete now' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('not made to confirm this');
  expect(await left()).toEqual(['one.jpg', 'two.jpg']);
  await confirmIdentity(page, maker);
  await expect(page.getByText('one.jpg was deleted.')).toBeVisible();
  // One check, one deletion.
  await ask('two.jpg');
  await expect(page.getByRole('dialog', { name: 'Confirm it’s you to delete this' })).toBeVisible();
  expect(await left()).toEqual(['two.jpg']);
});

// How often Matlao asks is the member's choice (M-219). It counts on every device; only a looser choice needs a check.
test('a member chooses how often Matlao asks before a deletion', async ({ open }) => {
  const member = unique('Esi Member');
  const page = await open(member, '/account/#deletion-check');
  const accountId = await accountOf(member);
  const choices = page.getByRole('group', { name: 'Identity verification before deletion' });
  await expect(choices.getByRole('radio', { name: /^Every time/ })).toBeChecked();
  await choices.getByRole('radio', { name: /^Once a week/ }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Leave it as it is' }).click();
  await expect(page.getByText('Your setting was not changed.')).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await confirmIdentity(page, member, 'Save my choice');
  await expect(page.getByText('Saved. Matlao asks once a week.')).toBeVisible();

  // On another device, two deletions without a question.
  const laptop = await open(member, '/library/');
  await laptop.locator('input[type=file][aria-label]').first().setInputFiles(['one.jpg', 'two.jpg', 'three.jpg'].map(name => ({ name, mimeType: 'image/jpeg', buffer: look })));
  await expect(laptop.getByRole('button', { name: 'Delete three.jpg' })).toBeVisible();
  await db.query("UPDATE media_assets SET created_at=now()-interval '2 days' WHERE account_id=$1", [accountId]);
  const press = async (name: string) => {
    await laptop.getByRole('button', { name: 'Delete ' + name }).click();
    await laptop.getByRole('group', { name: 'Delete ' + name }).getByRole('button', { name: 'Delete', exact: true }).click();
  };
  for (const name of ['one.jpg', 'two.jpg']) {
    await press(name);
    await expect(laptop.getByText(name + ' was deleted.')).toBeVisible();
  }
  // Seven days later it asks again.
  await db.query("UPDATE identities SET deletion_checked_at=now()-interval '169 hours' WHERE account_id=$1", [accountId]);
  await press('three.jpg');
  await expect(laptop.getByRole('dialog', { name: 'Confirm it’s you to delete this' })).toBeVisible();

  // Back to every time without a check.
  await page.getByRole('button', { name: 'Change identity verification before deletion' }).click();
  await choices.getByRole('radio', { name: /^Every time/ }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved. Matlao asks before every deletion.')).toBeVisible();
});

// Staff acting for a curated account came back as themselves and could delete nothing (M-231).
test('a deletion in a curated account comes back to that account, also when AccessLobby ended the old sign-in meanwhile', async ({ open }) => {
  const manager = unique('Yaw Manager');
  await open(manager, '/');
  await giveRole(manager, 'account_manager');
  const curated = randomUUID();
  const name = unique('Curated Picks');
  await db.query("INSERT INTO accounts(id,kind,display_name,plan,managed) VALUES($1,'personal',$2,'Basic',true)", [curated, name]);
  // A new sign-in, because staff need a recent password.
  const page = await open(manager, '/curated-accounts/');
  await page.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Switch in' }).click();
  await page.waitForURL(url => url.pathname === '/studio/');
  await page.goto('/library/');
  await page.locator('input[type=file][aria-label]').first().setInputFiles({ name: 'old.jpg', mimeType: 'image/jpeg', buffer: look });
  await expect(page.getByRole('button', { name: 'Delete old.jpg' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete old.jpg' }).click();
  // Everything in a curated account asks, but an unused new file does not: make it an older one.
  await db.query("UPDATE media_assets SET created_at=now()-interval '2 days' WHERE account_id=$1", [curated]);
  await page.getByRole('group', { name: 'Delete old.jpg' }).getByRole('button', { name: 'Delete', exact: true }).click();
  const question = page.getByRole('dialog', { name: /^Confirm it’s you/ });
  const [window] = await Promise.all([page.waitForEvent('popup'), question.getByRole('button', { name: 'Confirm it’s you' }).click()]);
  await db.query('UPDATE auth_sessions SET revoked_at=now() WHERE active_account_id=$1', [curated]);
  await window.getByLabel('Who is signing in?').fill(manager);
  await window.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete now' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(async () => (await db.query('SELECT status FROM media_assets WHERE account_id=$1', [curated])).rows[0].status).toBe('deleted');
});
