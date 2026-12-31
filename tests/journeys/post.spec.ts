import { readFileSync } from 'node:fs';
import { accountOf, expect, expectPhoto, test, unique } from './fixtures.ts';
import { recording } from './recording.ts';

// Post: a new maker publishes a first look with a photo, a spoken explanation and a place.
// The upload, the worker's checks and the publishing are the real ones.
test('a new maker publishes a first look and a guest can see it', async ({ open, page }) => {
  const maker = unique('Akos Maker');
  const title = unique('Copper twists');
  const studio = await open(maker, '/studio/');
  const upload = studio.locator('input[type=file][aria-label]').first();
  const next = studio.getByRole('button', { name: 'Continue' });

  await upload.setInputFiles({ name: 'twists.jpg', mimeType: 'image/jpeg', buffer: readFileSync(new URL('./files/look.jpg', import.meta.url)) });
  const photo = studio.getByRole('checkbox', { name: /twists/ });
  // Studio puts a new file on the post by itself, a moment after it shows it. A click in between takes it off again.
  await expect(photo).toBeChecked();
  // Too short is said with its length, before anything is sent (M-231).
  await upload.setInputFiles([2, 3].map(seconds => ({ name: seconds === 2 ? 'short.wav' : 'other.wav', mimeType: 'audio/wav', buffer: recording(seconds) })));
  await expect(studio.getByText('other.wav is 3 seconds long.')).toBeVisible();
  await expect(studio.getByText('short.wav is 2 seconds long. Record at least 60 seconds to continue.')).toBeVisible();
  await expect(studio.getByRole('combobox', { name: /recording/i, includeHidden: true }).locator('option', { hasText: 'short' })).toHaveCount(0);
  await upload.setInputFiles({ name: 'explained.wav', mimeType: 'audio/wav', buffer: recording(62) });
  const recordings = studio.getByRole('combobox', { name: /recording/i, includeHidden: true });
  await expect(recordings.locator('option', { hasText: 'explained' })).toHaveCount(1);
  await next.click();

  await recordings.selectOption({ index: 1 });
  // The formatting buttons change the words that are selected (M-221).
  await studio.getByText('Add more context').click();
  const context = studio.getByRole('textbox', { name: 'More context' });
  await context.fill('light braids');
  await context.evaluate((box: HTMLTextAreaElement) => box.setSelectionRange(0, 5));
  await studio.getByRole('button', { name: 'Bold' }).click();
  await expect(context).toHaveValue('**light** braids');
  await next.click();

  await studio.getByLabel(/post title/i).fill(title);
  await studio.getByText('Create a collection').click();
  await studio.getByLabel('Collection name').fill('Twists');
  await studio.getByRole('button', { name: 'Add collection' }).click();
  await expect(studio.getByRole('combobox', { name: 'Collection' })).not.toHaveValue('');
  await studio.getByLabel(/town, neighbourhood or area/i).fill('Madina');
  await studio.getByRole('list', { name: 'Matching places' }).getByRole('button', { name: /Madina.*Accra/ }).first().click();
  await studio.getByRole('checkbox', { name: /permission to share/i }).check();
  await next.click();
  await studio.getByRole('button', { name: 'Submit post' }).click();
  await studio.waitForURL(/\/post\//);
  await expect(studio.getByRole('heading', { name: title, level: 1 })).toBeVisible();

  // Someone else, not signed in, sees it once the worker has published it.
  const id = new URL(studio.url()).searchParams.get('id');
  await expect.poll(async () => (await page.request.get('/api/posts/' + id)).status(), { timeout: 30_000 }).toBe(200);
  await page.goto('/profile/?id=' + await accountOf(maker));
  await page.getByRole('main').getByRole('link', { name: /Twists/ }).first().click();
  await page.getByRole('main').getByRole('article').getByRole('link', { name: new RegExp(maker) }).first().click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  await expect(page.getByRole('main').getByText('Madina').first()).toBeVisible();
  await expectPhoto(page.getByRole('main').getByRole('article').getByRole('img').first());
  // It has no transcript yet, and still plays for someone who is not signed in (M-221).
  await expect(page.getByText('No transcript yet')).toBeVisible();
  await page.getByRole('button', { name: /^Play/ }).first().click();
  await expect(page.getByRole('button', { name: /^Pause/ }).first()).toBeVisible();
  // The voice note can be fetched by someone who is not signed in.
  const { post } = await (await page.request.get('/api/posts/' + id)).json();
  const voice = await page.request.get(post.narration.url);
  expect(voice.status()).toBe(200);
  expect(voice.headers()['content-type']).toMatch(/^audio\//);
});
