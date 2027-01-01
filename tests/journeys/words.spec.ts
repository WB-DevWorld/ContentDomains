import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { addVoiceNote, db, expect, test } from './fixtures.ts';
import { recording } from './recording.ts';

const heard = 'I did these braids for Afi in Ossu on Sunday.';
const corrected = 'I did these braids for Efe in Osu on Sunday.';

/** What the AI heard, as its worker keeps it. The AI service itself is not part of these journeys. */
const aiHeard = async (assetId: string) => {
  const id = randomUUID();
  await db.query("INSERT INTO transcript_versions(id,asset_id,source,transcript) VALUES($1,$2,'ai',$3)", [id, assetId, heard]);
  return id;
};

test('a maker corrects the words of a voice note, everybody reads them, and the article waits for their press', async ({ open, page, maker }) => {
  await addVoiceNote(maker);
  const { rows: [post] } = await db.query('SELECT narration_asset_id AS asset FROM posts WHERE id=$1', [maker.postId]);
  const original = await aiHeard(post.asset);
  const article = 'The first article. ' + 'word '.repeat(300);
  await db.query("UPDATE posts SET narration_transcript=$2,article=$3,article_origin='ai_assisted',article_status='ready' WHERE id=$1", [maker.postId, heard, article]);
  await db.query("INSERT INTO article_versions(post_id,source,article,original_transcript_id,transcript_id) VALUES($1,'ai',$2,$3,$3)", [maker.postId, article, original]);

  const own = await open(maker.name, '/post/?id=' + maker.postId);
  await own.getByRole('button', { name: 'Correct the transcript' }).click();
  const field = own.getByRole('textbox', { name: 'Transcript' });
  await expect(field).toHaveValue(heard);
  await expect(field).toBeFocused();
  await expect(own.getByLabel('Your recording')).toBeVisible();
  await field.fill(corrected);
  await own.getByRole('button', { name: 'Save transcript' }).click();
  await expect(own.getByText('Saved. Everyone now reads your version.')).toBeVisible();
  await expect(own.getByRole('region', { name: 'In their own words' }).getByText(corrected)).toBeVisible();

  // A guest reads the corrected words, and nothing tells them what the AI heard.
  await page.goto('/post/?id=' + maker.postId);
  await expect(page.getByRole('region', { name: 'In their own words' }).getByText(corrected)).toBeVisible();
  const seen = await page.request.get('/api/posts/' + maker.postId);
  expect(await seen.text()).not.toContain('Ossu');
  expect((await page.request.get('/api/posts/' + maker.postId + '/transcript')).status()).toBe(401);

  // What the AI heard is kept, and can be taken back.
  await own.getByRole('button', { name: 'Correct the transcript' }).click();
  await own.getByText('Earlier versions').click();
  await expect(own.getByText('Written by the AI', { exact: true })).toBeVisible();
  await own.getByRole('button', { name: /Go back to the AI/ }).click();
  await expect(field).toHaveValue(heard);
  await own.getByRole('button', { name: 'Cancel' }).click();
  await expect(own.getByRole('region', { name: 'In their own words' }).getByText(corrected)).toBeVisible();

  // The article did not change by itself. A new one is written only after a press and a yes.
  await expect(own.getByText(/Your article was written before you corrected these words/)).toBeVisible();
  expect((await db.query('SELECT article FROM posts WHERE id=$1', [maker.postId])).rows[0].article).toBe(article);
  await own.getByRole('button', { name: 'Write the article again' }).click();
  await expect(own.getByText(/counts as one of your AI-written articles/)).toBeVisible();
  await own.getByRole('button', { name: 'Keep this article' }).click();
  expect((await db.query("SELECT 1 FROM jobs WHERE kind='regenerate-article' AND payload->>'postId'=$1", [maker.postId])).rows).toHaveLength(0);
});

test('a maker checks the words in Studio before posting, and they never go to another recording', async ({ open, maker }) => {
  const studio = await open(maker.name, '/studio/');
  const upload = studio.locator('input[type=file][aria-label]').first();
  await upload.setInputFiles(['first', 'second'].map(name => ({ name: name + '.wav', mimeType: 'audio/wav', buffer: recording(62) })));
  const recordings = studio.getByRole('combobox', { name: /recording/i, includeHidden: true });
  await expect(recordings.locator('option', { hasText: 'second' })).toHaveCount(1);
  await expect.poll(async () => (await db.query("SELECT count(*)::int AS ready FROM media_assets WHERE account_id=$1 AND kind='audio' AND status='ready'", [maker.accountId])).rows[0].ready, { timeout: 30_000 }).toBe(2);
  const { rows: [first] } = await db.query("SELECT id FROM media_assets WHERE account_id=$1 AND file_name='first.wav'", [maker.accountId]);
  await aiHeard(first.id);

  await upload.setInputFiles({ name: 'twists.jpg', mimeType: 'image/jpeg', buffer: readFileSync(new URL('./files/look.jpg', import.meta.url)) });
  await expect(studio.getByRole('checkbox', { name: /twists/ })).toBeChecked();
  await studio.getByRole('button', { name: 'Continue' }).click();
  await recordings.selectOption(first.id);
  const words = studio.getByRole('textbox', { name: 'What you say in the recording' });
  await studio.getByRole('button', { name: /Use the AI/ }).click();
  await expect(words).toHaveValue(heard);
  await words.fill(corrected);
  await expect(studio.getByRole('button', { name: /Go back to the AI/ })).toBeVisible();
  await recordings.selectOption({ label: await recordings.locator('option', { hasText: 'second' }).innerText() });
  await expect(words).toHaveValue('');
  await expect(studio.getByRole('button', { name: 'Write my words down now' })).toBeVisible();
});
