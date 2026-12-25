import { accountOf, db, expect, test } from './fixtures.ts';

// Delete: a member takes down a look, then closes the account, and both are really gone.
test('a maker deletes a look, then the account, and nothing public is left', async ({ open, page, maker }) => {
  test.setTimeout(120_000);
  const making = await open(maker.name, '/post/?id=' + maker.postId);
  await making.getByText('Post details').click();
  await making.getByRole('button', { name: 'Delete post' }).click();
  await making.getByRole('alert').getByRole('button', { name: 'Delete post' }).click();
  await making.waitForURL(/\/library\//);
  expect((await page.request.get('/api/posts/' + maker.postId)).status()).toBe(404);

  await making.goto('/account/#your-data');
  await making.getByRole('button', { name: 'Delete account' }).click();
  await making.getByLabel(/type delete/i).fill('DELETE');
  await making.getByRole('button', { name: /delete my account/i }).click();
  await expect(making.getByRole('status').filter({ hasText: /will be deleted on/i })).toBeVisible();

  // Move the promised 30 days into the past, then let the real worker do its next round.
  await db.query("UPDATE account_deletions SET requested_at=now()-interval '31 days', due_at=now()-interval '1 minute' WHERE account_id=$1", [maker.accountId]);
  await expect.poll(async () => (await db.query('SELECT completed_at FROM account_deletions WHERE account_id=$1', [maker.accountId])).rows[0].completed_at, { timeout: 80_000, intervals: [2000] }).not.toBeNull();

  await page.goto('/profile/?id=' + maker.accountId);
  await expect(page.getByRole('main')).toContainText(/\w/);
  await expect(page.getByText(maker.name)).toHaveCount(0);
  await page.goto('/explore/?q=' + encodeURIComponent(maker.service));
  await expect(page.getByRole('main').getByRole('status').first()).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: maker.service })).toHaveCount(0);

  // Coming back later starts a new, empty profile and never reopens the old one.
  await open(maker.name);
  expect(await accountOf(maker.name)).not.toBe(maker.accountId);
});
