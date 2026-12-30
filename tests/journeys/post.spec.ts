import { readFileSync } from 'node:fs';
import { accountOf, expect, expectPhoto, test, unique } from './fixtures.ts';

/** A quiet tone long enough to be a narration (60 seconds is the least), as a plain WAV file. */
function recording(seconds: number) {
  const rate = 8000, samples = seconds * rate, file = Buffer.alloc(44 + samples * 2);
  file.write('RIFF', 0); file.writeUInt32LE(36 + samples * 2, 4); file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22);
  file.writeUInt32LE(rate, 24); file.writeUInt32LE(rate * 2, 28); file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34);
  file.write('data', 36); file.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) file.writeInt16LE(Math.round(4000 * Math.sin(i * 2 * Math.PI * 220 / rate)), 44 + i * 2);
  return file;
}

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
  await upload.setInputFiles({ name: 'explained.wav', mimeType: 'audio/wav', buffer: recording(62) });
  const recordings = studio.getByRole('combobox', { name: /recording/i, includeHidden: true });
  await expect(recordings.locator('option', { hasText: 'explained' })).toHaveCount(1);
  await next.click();

  await recordings.selectOption({ index: 1 });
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
  // The voice note can be fetched by someone who is not signed in.
  const { post } = await (await page.request.get('/api/posts/' + id)).json();
  const voice = await page.request.get(post.narration.url);
  expect(voice.status()).toBe(200);
  expect(voice.headers()['content-type']).toMatch(/^audio\//);
});
