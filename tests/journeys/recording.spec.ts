import { readFileSync } from 'node:fs';
import { accountOf, db, expect, test, unique } from './fixtures.ts';

const look = readFileSync(new URL('./files/look.jpg', import.meta.url));
// The browser's own pretend microphone. WebKit has none, so in Safari's engine recording is not tried (README).
test.use({ launchOptions: async ({ browserName }, use) => use(browserName === 'chromium' ? { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } : {}) });
test.skip(({ browserName }) => browserName === 'webkit', 'WebKit has no pretend microphone.');

// Remove, for a recording made in the app: the page must not go on offering it (M-186).
test('a deleted recording is not offered again', async ({ open }) => {
  const maker = unique('Akos Maker');
  const page = await open(maker, '/studio/');
  await db.query("UPDATE accounts SET plan='Ultra' WHERE id=$1", [await accountOf(maker)]);
  await page.reload();
  await page.locator('input[type=file][aria-label]').first().setInputFiles({ name: 'look.jpg', mimeType: 'image/jpeg', buffer: look });
  await page.getByRole('button', { name: 'Continue' }).click();
  const recorder = page.getByRole('region', { name: 'Record your explanation' });
  await recorder.getByRole('button', { name: 'Record' }).click();
  await page.waitForTimeout(31_000); // Ultra's shortest narration is 30 seconds.
  await recorder.getByRole('button', { name: 'Stop' }).click();
  await expect(recorder.getByText('Your recording is on this post')).toBeVisible();
  await page.getByRole('button', { name: 'Delete this recording' }).click();
  await page.getByRole('group', { name: /^Delete Spoken/ }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText(/was deleted\.$/)).toBeVisible();
  await expect(recorder.getByRole('button', { name: 'Record', exact: true })).toBeVisible();
  await expect(recorder.getByRole('button', { name: 'Use this recording' })).toHaveCount(0);
});
