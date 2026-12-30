import type { Page } from 'playwright/test';
import { accountOf, confirmIdentity, db, expect, giveRole, test, unique } from './fixtures.ts';

/** WhatsApp itself is never reached: its page is answered here, and the address it was opened with is the evidence. */
async function whatsappAfter(page: Page, press: () => Promise<void>): Promise<URL> {
  await page.context().route('https://wa.me/**', route => route.fulfill({ contentType: 'text/html', body: '<title>WhatsApp</title>' }));
  const [opened] = await Promise.all([page.context().waitForEvent('page'), press()]);
  await opened.waitForURL('https://wa.me/**');
  const url = new URL(opened.url());
  await opened.close();
  return url;
}

// Inviting one person on WhatsApp keeps them as a contact, to invite again or remove (M-216).
test('a member invites somebody by name and number, in their own words, and finds them in their contacts', async ({ open }) => {
  const me = unique('Efua Member');
  const page = await open(me, '/account/');
  await page.getByRole('button', { name: 'Invite on WhatsApp' }).click();
  await expect(page.getByLabel('Their name')).toBeFocused();
  await page.getByLabel('Their name').fill('Sample Friend');
  await page.getByLabel('Their WhatsApp number').fill('024 000');
  await page.getByRole('button', { name: 'Open WhatsApp to send' }).click();
  await expect(page.getByLabel('Their WhatsApp number')).toBeFocused();
  await expect(page.getByText('Enter a number like 024 123 4567')).toBeVisible();
  await page.getByLabel('Their WhatsApp number').fill('024 000 0001');

  const message = page.getByRole('textbox', { name: 'Message' });
  const usual = await message.inputValue();
  expect(usual).toMatch(/^Hi Sample Friend, join me on Matlao/);
  const link = usual.slice(usual.indexOf('http'));
  await message.fill('Come and see my braids');
  await page.getByRole('button', { name: 'Add the link' }).click();
  await expect(message).toHaveValue('Come and see my braids ' + link);

  const url = await whatsappAfter(page, () => page.getByRole('button', { name: 'Open WhatsApp to send' }).click());
  expect([url.pathname, url.searchParams.get('text')]).toEqual(['/233240000001', 'Come and see my braids ' + link]);
  await expect(page.getByText('Sample Friend is in your contacts.')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Invite on WhatsApp' })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Your contacts' }).click();
  const friend = page.getByRole('list', { name: 'Your contacts' }).getByRole('listitem').filter({ hasText: 'Sample Friend' });
  await expect(friend).toContainText('+233240000001');
  await friend.getByRole('button', { name: 'Invite again' }).click();
  await expect(page.getByLabel('Their WhatsApp number')).toHaveValue('+233240000001');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(friend.getByRole('button', { name: 'Invite again' })).toBeFocused();
  // Holding Enter opens the question and does not answer it.
  await friend.getByRole('button', { name: 'Remove' }).focus();
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(friend.getByText('Remove Sample Friend?')).toBeFocused();
  await friend.getByRole('button', { name: 'Keep' }).click();
  await expect(friend.getByRole('button', { name: 'Remove' })).toBeFocused();
  await friend.getByRole('button', { name: 'Remove' }).click();
  await friend.getByRole('button', { name: 'Yes, remove' }).click();
  await confirmIdentity(page, me);
  await expect(page.getByText('Sample Friend was removed.')).toBeVisible();
  expect((await db.query('SELECT 1 FROM account_contacts WHERE account_id=$1', [await accountOf(me)])).rows).toHaveLength(0);
});

test('an admin sends a code on WhatsApp and sees whom it went to', async ({ open }) => {
  const name = unique('Esi Admin');
  const page = await open(name);
  await giveRole(name, 'admin');
  await page.goto('/admin/invites/');
  await page.getByRole('button', { name: 'Make a code' }).click();
  await expect(page.getByText('Your code is first in the list.')).toBeVisible();
  const codes = page.getByRole('list', { name: 'Codes made by staff' });
  const code = (await codes.locator('code').first().innerText()).trim();
  const row = codes.getByRole('listitem').filter({ hasText: code });
  await row.getByRole('button', { name: 'WhatsApp invite' }).click();
  await row.getByLabel('Their name').fill('Sample Maker');
  await row.getByLabel('Their WhatsApp number').fill('+44 7700 900123');
  const url = await whatsappAfter(page, () => row.getByRole('button', { name: 'Open WhatsApp to send' }).click());
  expect(url.pathname).toBe('/447700900123');
  expect(url.searchParams.get('text')).toContain('/join/?code=' + code);
  await expect(row.getByText('Sample Maker is in your contacts.')).toBeVisible();
  await page.reload();
  await expect(row).toContainText('Sent to Sample Maker, not used yet');
});
