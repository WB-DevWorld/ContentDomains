import { accountOf, anotherLook, confirmIdentity, db, expect, settled, test } from './fixtures.ts';

// Delete: a member takes down a look, then closes the account, and both are really gone.
test('a maker deletes a look, then the account, and nothing public is left', async ({ open, page, maker }) => {
  test.setTimeout(120_000);
  const second = await anotherLook(maker);
  // What a visitor can read, asked of the server: a page that is still loading shows nothing either.
  const read = async (path: string) => (await page.request.get(path)).text();
  const publicPages = async () => (await Promise.all([`/api/accounts/${maker.accountId}/profile`, '/api/posts/' + second, '/api/search?q=' + encodeURIComponent(maker.service)].map(read)));
  const [profile, look, search] = await publicPages();
  expect(profile).toContain(maker.name);
  expect(look).toContain(second);
  expect(search).toContain(maker.serviceId);
  const { rows: [file] } = await db.query('SELECT m.object_key FROM post_media p JOIN media_assets m ON m.id=p.asset_id WHERE p.post_id=$1', [second]);
  const photo = '/journey-media/' + file.object_key;
  expect((await page.request.get(photo)).status()).toBe(200);

  const making = await open(maker.name, '/post/?id=' + maker.postId);
  // The page is drawn afresh once it knows the member, and what was opened before that is closed again.
  await expect(making.getByRole('main').getByRole('link', { name: 'Promote this post' })).toBeVisible();
  await settled(making);
  await making.getByText('Post details').click();
  await making.getByRole('button', { name: 'Delete post' }).click();
  await making.getByRole('alert').getByRole('button', { name: 'Delete post' }).click();
  await confirmIdentity(making, maker.name);
  await making.waitForURL(/\/library\//);
  expect((await page.request.get('/api/posts/' + maker.postId)).status()).toBe(404);

  await making.goto('/account/#your-data');
  await making.getByRole('button', { name: 'Delete account' }).click();
  await making.getByLabel(/type delete/i).fill('DELETE');
  await making.getByRole('button', { name: /delete my account/i }).click();
  await confirmIdentity(making, maker.name, 'Delete my account in 30 days');
  await expect(making.getByRole('status').filter({ hasText: /will be deleted on/i })).toBeVisible();

  // Move the promised 30 days into the past, then let the real worker do its next round.
  await db.query("UPDATE account_deletions SET requested_at=now()-interval '31 days', due_at=now()-interval '1 minute' WHERE account_id=$1", [maker.accountId]);
  await expect.poll(async () => (await db.query('SELECT completed_at FROM account_deletions WHERE account_id=$1', [maker.accountId])).rows[0].completed_at, { timeout: 80_000, intervals: [2000] }).not.toBeNull();

  // Gone from what is stored, not only hidden.
  const stored = await db.query(`SELECT display_name, (SELECT count(*)::int FROM content_offerings WHERE account_id=a.id AND status='active') AS services,
    (SELECT count(*)::int FROM posts WHERE account_id=a.id AND status<>'deleted') AS looks FROM accounts a WHERE id=$1`, [maker.accountId]);
  expect(stored.rows[0]).toEqual({ display_name: 'Deleted account', services: 0, looks: 0 });
  for (const answer of await publicPages()) for (const trace of [maker.name, maker.serviceId, second]) expect(answer).not.toContain(trace);
  expect((await page.request.get('/api/posts/' + second)).status()).toBe(404);
  // The photo leaves the file store a moment after the account does.
  await expect.poll(async () => (await page.request.get(photo)).status(), { timeout: 20_000 }).toBe(404);
  // And from the pages, once each has its final answer.
  await page.goto('/profile/?id=' + maker.accountId);
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText(/unavailable|deleted account/i);
  await expect(page.getByText(maker.name)).toHaveCount(0);
  await page.goto('/explore/?q=' + encodeURIComponent(maker.service));
  // A search drops a word nothing has, or reads it as a misspelling of one it knows (M-173): the letters at the end of
  // this name are close to those of another maker's in about one run of 130. Other services may show; this one never does.
  await expect(page.getByRole('heading', { name: 'No matching posts' }).or(page.getByText(/^(nothing had all of these words|showing results for)/i))).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: maker.service })).toHaveCount(0);

  // Coming back later starts a new, empty profile and never reopens the old one.
  await open(maker.name);
  expect(await accountOf(maker.name)).not.toBe(maker.accountId);
});
