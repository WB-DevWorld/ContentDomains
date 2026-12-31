import { db, expect, expectPhoto, test } from './fixtures.ts';

// Profile picture: everyone sees it, or its owner knows that they do not (found in staff testing).
test('a private photo becomes the profile picture only with a yes, and initials stand in for a picture nobody else can open', async ({ open, page, maker, browser, contextOptions }) => {
  const { rows } = await db.query('SELECT asset_id FROM post_media WHERE post_id=$1', [maker.postId]);
  const photo = rows[0].asset_id as string;
  const setting = async () => (await db.query('SELECT visibility FROM media_assets WHERE id=$1', [photo])).rows[0].visibility;
  await db.query("UPDATE media_assets SET visibility='private' WHERE id=$1", [photo]);

  const making = await open(maker.name, '/me/');
  await making.getByRole('button', { name: 'Edit profile' }).click();
  await making.getByRole('button', { name: 'look.jpg' }).click();
  const question = making.getByRole('group', { name: 'Your profile picture' });
  await expect(question).toBeFocused();
  await question.getByRole('button', { name: 'Choose another' }).click();
  await expect(question).toHaveCount(0);
  await expect(making.getByRole('button', { name: 'Initials' })).toBeFocused();
  await making.getByRole('button', { name: 'look.jpg' }).click();
  // Saving first brings back the question instead of deciding for them.
  await making.getByRole('button', { name: 'Save profile' }).click();
  await expect(question).toBeFocused();
  await question.getByRole('button', { name: 'Use this photo' }).click();
  await expect(question).toContainText('becomes public when you save');
  expect(await setting()).toBe('private');
  await making.getByRole('button', { name: 'Save profile' }).click();
  await expectPhoto(making.locator('.ct-portrait img'));
  expect(await setting()).toBe('public');

  const profile = `/profile/?id=${maker.accountId}`;
  await page.goto(profile);
  await expectPhoto(page.locator('.ct-portrait img'));
  // A picture that does not arrive leaves initials, not an empty tile.
  // A new visitor, because a browser that has the photo already may show it from its own store.
  const visitor = await (await browser.newContext(contextOptions)).newPage();
  await visitor.route(`**/api/media/${photo}/content**`, route => route.fulfill({ status: 404, body: '' }));
  await visitor.goto(profile);
  await expect(visitor.locator('.ct-portrait')).toHaveText('EM');
  await visitor.context().close();

  // The library warns before the picture is closed to others, and the profile says what they see.
  await db.query("UPDATE accounts SET plan='Pro' WHERE id=$1", [maker.accountId]);
  await making.goto('/library/');
  await making.getByText('Who can see this file · Everyone').click();
  await making.getByRole('radio', { name: /Only me/ }).check();
  await expect(making.getByText(/This is your profile picture/)).toBeVisible();
  await making.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(setting).toBe('private');
  await page.reload();
  await expect(page.locator('.ct-portrait')).toHaveText('EM');
  await expect(page.locator('.ct-portrait img')).toHaveCount(0);
  await making.goto('/me/');
  await expect(making.getByText('Other people see your initials, not this picture.')).toBeVisible();
  await making.getByRole('button', { name: 'Make this photo public' }).click();
  await expect(making.getByText('Everyone can see your profile picture now.')).toBeFocused();
  expect(await setting()).toBe('public');
});
