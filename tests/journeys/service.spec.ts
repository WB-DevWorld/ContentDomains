import { readFileSync } from 'node:fs';
import { accountOf, db, expect, expectPhoto, test, unique } from './fixtures.ts';

// Service: somebody sees a service in the feed, opens it over the post, and books or asks without losing their place (M-220).
test('a service opens over the feed, Back returns to the same post, and it leads to booking and asking', async ({ open, page, maker }) => {
  await db.query("INSERT INTO booking_schedules(account_id,time_zone,days,finish_by_close,closed_on_holidays) VALUES($1,'Africa/Accra',$2::jsonb,true,false)",
    [maker.accountId, JSON.stringify(Object.fromEntries(Array.from({ length: 7 }, (_, weekday) => [weekday, { opens: 480, closes: 1080 }])))]);

  // A guest, in the feed.
  await page.goto('/');
  // Pressed before the page's scripts run, the line is a plain link to the post at its services. Here the sheet is meant.
  await page.waitForFunction(() => Object.keys(document.querySelector('a.ct-offer-line') ?? {}).some(key => key.startsWith('__reactProps')));
  // The sheet hides a moment before its step in the history is taken back; a person is never that fast, a test is.
  const stepBack = () => page.waitForFunction(() => !(history.state as { matlaoSheet?: string } | null)?.matlaoSheet);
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
  await stepBack();

  // Forward opens it once more, and the line still works after that.
  await page.goForward();
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await stepBack();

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

// Issue 10 of the staff test: sellers saw file names instead of photos, and could not add one in the form.
test('a new maker adds a product with photos uploaded inside its form, and is asked before a private photo is shown', async ({ open, page }) => {
  const maker = unique('Esi Maker');
  const product = unique('Shea hair butter');
  const buffer = readFileSync(new URL('./files/look.jpg', import.meta.url));
  const making = await open(maker, '/listings/');
  await making.getByRole('button', { name: 'Add a product or service' }).click();
  await making.getByLabel('Name', { exact: true }).fill(product);
  await making.getByLabel('Description', { exact: true }).fill('Whipped by hand, for dry ends.');
  await expect(making.getByText('No photos yet. Upload the first one here.')).toBeVisible();
  const submit = making.getByRole('button', { name: 'Add to my account' });
  await expect(submit).toBeDisabled();
  await expect(making.getByText('Still needed: a photo, a place and your permission, in the last box above.')).toBeVisible();

  // The first photo loses its connection once. The second one goes on, and the first is tried again on its own.
  let cut = false;
  await making.route('**/journey-media/**', route => {
    if (cut || route.request().method() !== 'PUT') return route.continue();
    cut = true;
    return route.abort();
  });
  await making.locator('input[type=file][aria-label="Upload photos"]').setInputFiles(['front.jpg', 'back.jpg'].map(name => ({ name, mimeType: 'image/jpeg', buffer })));
  const [front, back] = [/front/, /back/].map(name => making.getByRole('checkbox', { name }));
  await expect(back).toBeChecked();
  await making.getByRole('button', { name: 'Try again front.jpg' }).click();
  await expect(front).toBeChecked();
  await expect(making.getByText('Photo 1, shown first')).toBeVisible();
  await expectPhoto(making.locator('label', { has: front }).locator('img'));

  await making.getByLabel(/town, neighbourhood or area/i).fill('Madina');
  await making.getByRole('list', { name: 'Matching places' }).getByRole('button', { name: /Madina.*Accra/ }).first().click();
  await making.getByRole('checkbox', { name: /permission to publish/i }).check();
  // What was typed before the upload is still there.
  await expect(making.getByLabel('Name', { exact: true })).toHaveValue(product);
  await expect(submit).toBeEnabled({ timeout: 30_000 });
  await submit.click();
  await expect(making.getByText(product + ' was added to your account.')).toBeVisible();

  // A visitor can open its photo.
  const accountId = await accountOf(maker);
  // Their profile opens to others with their first post, so the photo is asked for by its own address.
  const photo = '/api/media/' + (await db.query("SELECT id FROM media_assets WHERE account_id=$1 AND file_name='front.jpg'", [accountId])).rows[0].id + '/content';
  expect((await page.request.get(photo)).status()).toBe(200);

  // A photo that only the maker can see is not made public without asking.
  await db.query("UPDATE media_assets SET visibility='private' WHERE account_id=$1 AND file_name='front.jpg'", [accountId]);
  const setting = async () => (await db.query("SELECT visibility FROM media_assets WHERE account_id=$1 AND file_name='front.jpg'", [accountId])).rows[0].visibility;
  await making.reload();
  await making.getByRole('button', { name: 'Add a product or service' }).click();
  await front.check();
  await expect(making.getByText('This photo is private. People will see it with your product. Make it public?')).toBeVisible();
  await expect(making.getByText(/One of your photos isn’t public yet/)).toBeVisible();
  await making.getByRole('button', { name: 'Leave it out' }).click();
  await expect(front).not.toBeChecked();
  expect(await setting()).toBe('private');
  await front.check();
  await making.getByRole('button', { name: 'Make it public' }).click();
  await expect(front).toBeFocused();
  await expect(front).toBeChecked();
  expect(await setting()).toBe('public');
});
