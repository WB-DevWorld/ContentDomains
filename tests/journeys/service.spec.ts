import { db, expect, test, unique } from './fixtures.ts';

// Service: somebody sees a service in the feed, opens it over the post, and books or asks without losing their place (M-220).
test('a service opens over the feed, Back returns to the same post, and it leads to booking and asking', async ({ open, page, maker }) => {
  await db.query("INSERT INTO booking_schedules(account_id,time_zone,days,finish_by_close,closed_on_holidays) VALUES($1,'Africa/Accra',$2::jsonb,true,false)",
    [maker.accountId, JSON.stringify(Object.fromEntries(Array.from({ length: 7 }, (_, weekday) => [weekday, { opens: 480, closes: 1080 }])))]);

  // A guest, in the feed.
  await page.goto('/');
  const line = page.getByRole('link', { name: maker.service });
  await expect(line).toContainText('By ' + maker.name);
  await expect(line).toContainText('from GH₵400');
  await line.scrollIntoViewIfNeeded();
  const place = await page.evaluate(() => scrollY);
  await line.click();
  const sheet = page.getByRole('dialog', { name: maker.service });
  await expect(sheet.getByRole('link', { name: 'Book', exact: true })).toBeVisible();
  await expect(sheet.getByText('GH₵40 to book, the rest at your appointment.')).toBeVisible();
  await expect(sheet.getByRole('group', { name: /^Next free times/ })).toBeVisible();

  // The phone's Back button closes it, and so does Escape. The feed has not moved.
  await page.goBack();
  await expect(sheet).toBeHidden();
  expect(new URL(page.url()).pathname).toBe('/');
  await expect(line).toBeFocused();
  expect(Math.abs(await page.evaluate(() => scrollY) - place)).toBeLessThan(5);
  await line.press('Enter');
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(line).toBeFocused();

  // Forward opens it once more, and the line still works after that.
  await page.goForward();
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();

  // On to Book, and Back: the service is open again over the same post.
  await line.click();
  await sheet.getByRole('link', { name: 'Book', exact: true }).click();
  await page.waitForURL(/\/book\//);
  await page.goBack();
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Book', exact: true })).toBeVisible();

  // A member asks from there, with words that are ready to send.
  const asking = await open(unique('Adjoa Client'), '/');
  await asking.getByRole('link', { name: maker.service }).click();
  const theirs = asking.getByRole('dialog', { name: maker.service });
  await theirs.getByRole('button', { name: 'Ask Efua' }).click();
  await expect(theirs.getByRole('textbox')).toHaveValue(/^Hi Efua, I’m interested in Knotless braids/);
  // Escape puts the message away, not the service.
  await asking.keyboard.press('Escape');
  await expect(theirs.getByRole('textbox')).toBeHidden();
  await expect(theirs).toBeVisible();
  await theirs.getByRole('button', { name: 'Ask Efua' }).click();
  await theirs.getByRole('button', { name: 'Send' }).click();
  await expect(theirs.getByRole('status').filter({ hasText: /sent/i })).toBeVisible();
  await theirs.getByRole('button', { name: 'Close' }).click();
  await expect(theirs).toBeHidden();

  // Somebody who signed in to ask finds the message open.
  await asking.goto(`/post/?id=${maker.postId}#ask`);
  await expect(theirs.getByRole('textbox')).toHaveValue(/^Hi Efua/);
  expect(new URL(asking.url()).hash).toBe('');
  await theirs.getByRole('button', { name: 'Close' }).click();
  await expect(theirs).toBeHidden();
  await expect(asking.getByRole('heading', { name: maker.title, level: 1 })).toBeVisible();

  // The maker sees that it is theirs, and is not asked to book it.
  const making = await open(maker.name, '/');
  await making.getByRole('link', { name: maker.service }).click();
  const mine = making.getByRole('dialog', { name: maker.service });
  await expect(mine.getByRole('link', { name: 'Edit your service' })).toBeVisible();
  await expect(mine.getByRole('link', { name: 'Book', exact: true })).toBeHidden();
});
