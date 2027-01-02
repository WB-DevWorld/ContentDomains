import { readFileSync } from 'node:fs';
import type { Page } from 'playwright/test';
import { db, expect, test, unique } from './fixtures.ts';
import { recording } from './recording.ts';

// Pressed before the page's scripts run, the line is a plain link to the post at its services. Here the sheet is meant.
const sheetsReady = (page: Page) => page.waitForFunction(() => Object.keys(document.querySelector('a.ct-offer-line') ?? {}).some(key => key.startsWith('__reactProps')));

// Recommend: a member shares somebody else's service in a post of their own. The post stays a post, the service
// keeps its provider's name, and the provider hears of it and may take it off (M-220).
test('a member recommends somebody else’s service, people open the post, the service or its provider, and the provider can take it off', async ({ open, page, maker }) => {
  const fan = unique('Ama Fan');
  const title = unique('My braids after five weeks');

  // From the service itself into a post.
  const sharing = await open(fan, '/');
  await sheetsReady(sharing);
  await sharing.getByRole('link', { name: maker.service }).click();
  await sharing.getByRole('dialog', { name: maker.service }).getByRole('link', { name: 'Recommend this in a post' }).click();
  await sharing.waitForURL(/\/studio\//);
  await expect(sharing.getByText('The service you chose is added to this post.')).toBeVisible();
  const upload = sharing.locator('input[type=file][aria-label]').first();
  const next = sharing.getByRole('button', { name: 'Continue' });
  await upload.setInputFiles({ name: 'after.jpg', mimeType: 'image/jpeg', buffer: readFileSync(new URL('./files/look.jpg', import.meta.url)) });
  await expect(sharing.getByRole('checkbox', { name: /after/ })).toBeChecked();
  await upload.setInputFiles({ name: 'told.wav', mimeType: 'audio/wav', buffer: recording(62) });
  const recordings = sharing.getByRole('combobox', { name: /recording/i, includeHidden: true });
  await expect(recordings.locator('option', { hasText: 'told' })).toHaveCount(1);
  await next.click();
  await recordings.selectOption({ index: 1 });
  await next.click();
  await sharing.getByLabel(/post title/i).fill(title);
  await sharing.getByLabel(/town, neighbourhood or area/i).fill('Madina');
  await sharing.getByRole('list', { name: 'Matching places' }).getByRole('button', { name: /Madina.*Accra/ }).first().click();
  // Whose it is stands beside the choice. Another can be found by name.
  await expect(sharing.getByText('By ' + maker.name)).toBeVisible();
  await sharing.getByRole('button', { name: 'Change what this post shows' }).click();
  await sharing.getByRole('searchbox', { name: 'Somebody else’s service' }).fill(maker.name);
  await sharing.getByRole('button', { name: new RegExp(maker.service) }).click();
  await expect(sharing.getByText(/Efua is told, and can take it off again/)).toBeVisible();
  await sharing.getByRole('checkbox', { name: /permission to share/i }).check();
  await next.click();
  await sharing.getByRole('button', { name: 'Submit post' }).click();
  await sharing.waitForURL(/\/post\//);
  const id = new URL(sharing.url()).searchParams.get('id')!;
  await expect.poll(async () => (await page.request.get('/api/posts/' + id)).status(), { timeout: 30_000 }).toBe(200);

  // A guest meets it in the feed: the post by its author, the service by its provider.
  await page.goto('/');
  const card = page.locator('#post-' + id);
  const line = card.getByRole('link', { name: maker.service });
  await expect(line).toContainText('By ' + maker.name);
  await expect(line).toContainText('Recommended by Ama');
  // The service opens over the feed, names its provider and leads to them, and leads into the post.
  await sheetsReady(page);
  await line.click();
  const sheet = page.getByRole('dialog', { name: maker.service });
  await expect(sheet.getByText('Recommended by ' + fan)).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Book', exact: true })).toBeVisible();
  await sheet.getByRole('link', { name: new RegExp('Offered by ' + maker.name) }).click();
  await page.waitForURL(/\/profile\/|\/@/);
  await expect(page.getByRole('heading', { name: maker.name, level: 1 })).toBeVisible();
  await page.goBack();
  await sheet.getByRole('link', { name: 'View their post' }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  // The post opens from its words, and from its photo, without passing the service.
  await page.goto('/');
  await card.getByRole('link', { name: 'View post by ' + fan }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  await expect(sheet).toBeHidden();
  await page.goto('/');
  await card.getByRole('button', { name: /^View full photo/ }).click();
  await page.getByRole('dialog', { name: 'Photos from ' + fan }).getByRole('link', { name: 'View post' }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();

  // The provider hears of it, finds it as theirs and takes it off. The post stays.
  const providing = await open(maker.name, '/activity/');
  await expect(providing.getByText(fan + ' recommended your service').first()).toBeVisible();
  await providing.goto(`/post/?id=${id}#services`);
  await providing.getByRole('button', { name: 'Take your service off this post' }).click();
  await providing.getByRole('button', { name: 'Take it off', exact: true }).click();
  await expect(providing.getByText('Nothing is attached to this post.')).toBeVisible();
  await page.goto('/');
  await expect(card).toBeVisible();
  await expect(card.getByRole('link', { name: maker.service })).toHaveCount(0);
  expect((await db.query("SELECT 1 FROM notifications WHERE post_id=$1 AND title='A service is no longer in your post'", [id])).rows).toHaveLength(1);

  // They can also stop all recommendations. The service itself stays, for everybody.
  await sharing.goto(`/post/?id=${maker.postId}#services`);
  await expect(sharing.getByRole('link', { name: 'Recommend this in a post' })).toBeVisible();
  await providing.goto('/account/#settings');
  await providing.getByRole('button', { name: 'Change recommendations of your services' }).click();
  const others = providing.getByRole('checkbox', { name: /Let others recommend my services/ });
  await expect(others).toBeChecked();
  await others.uncheck();
  await providing.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(providing.getByText('Saved.')).toBeVisible();
  await sharing.reload();
  await expect(sharing.getByRole('heading', { name: maker.service })).toBeVisible();
  await expect(sharing.getByRole('link', { name: 'Recommend this in a post' })).toHaveCount(0);
});
