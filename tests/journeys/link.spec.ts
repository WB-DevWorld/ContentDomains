import { randomBytes } from 'node:crypto';
import { db, expect, test, unique } from './fixtures.ts';

// Share: a maker sends a private collection by link, and whoever has it can open and like the looks.
test('a look in a collection shared by link opens and can be liked', async ({ open, page, maker }) => {
  const key = randomBytes(24).toString('base64url');
  const { rows } = await db.query("UPDATE collections SET visibility='link',link_token=$2 WHERE account_id=$1 RETURNING id", [maker.accountId, key]);
  const address = `/collection/?id=${rows[0].id}&key=${key}`;
  await page.goto(address);
  await page.getByRole('link', { name: new RegExp('Published by ' + maker.name) }).click();
  await expect(page.getByRole('heading', { name: maker.title })).toBeVisible();

  const friend = await open(unique('Adjoa Friend'), address);
  await friend.getByRole('button', { name: /^like/i }).first().click();
  await expect.poll(async () => (await db.query('SELECT 1 FROM post_likes WHERE post_id=$1', [maker.postId])).rowCount).toBe(1);
});
