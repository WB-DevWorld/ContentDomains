import { addPhoto, addVoiceNote, expect, expectPhoto, sayAdult, settled, test, unique } from './fixtures.ts';

// Find: someone with no account looks for a braider in their area and reaches the maker.
test('a guest finds a maker by style and place, and opens their work', async ({ page, maker }) => {
  await page.goto('/explore/');
  const search = page.getByRole('main').getByRole('searchbox');
  await search.fill('braider osu');
  await search.press('Enter');

  // Both halves of the answer: the service that can be booked, and the look it comes from.
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: maker.service })).toBeVisible();
  await expect(main.getByText(`${maker.name} · Osu`)).toBeVisible();

  await main.getByRole('link', { name: maker.title }).click();
  await expect(page.getByRole('heading', { name: maker.title, level: 1 })).toBeVisible();
  await expectPhoto(page.getByRole('img', { name: 'Knotless braids from the back' }).first());

  await page.getByRole('link', { name: maker.name }).first().click();
  await expect(page.getByRole('heading', { name: maker.name })).toBeVisible();
  await expect(page.getByRole('main').getByText(maker.service)).toBeVisible();
});

// EA-261, EA-262: on a short phone the photo stopped before the edge, and the menu cut the word Rankings.
test('the feed fills a short phone, with the arrows low on the photo, the voice note under it and the menu names whole', async ({ page, maker }) => {
  await addPhoto(maker);
  await addVoiceNote(maker);
  await page.setViewportSize({ width: 360, height: 648 });
  await page.goto('/');
  const post = page.getByRole('article', { name: new RegExp('posted by ' + maker.name) });
  const photo = post.getByRole('img', { name: 'Knotless braids from the back' });
  await expectPhoto(photo);
  const frame = (await photo.boundingBox())!;
  expect(frame.width).toBe(360);

  const next = post.getByRole('button', { name: 'Next photo' });
  const arrow = (await next.boundingBox())!;
  expect(arrow.y, 'in the lowest fifth of the photo').toBeGreaterThan(frame.y + frame.height * 0.8);
  expect(arrow.y + arrow.height, 'and still on it').toBeLessThanOrEqual(frame.y + frame.height);
  const voice = (await post.getByRole('group', { name: /^Spoken explanation of/ }).boundingBox())!;
  const like = (await post.getByRole('button', { name: /^like/i }).first().boundingBox())!;
  expect(voice.y, 'the voice note starts under the photo').toBeGreaterThanOrEqual(frame.y + frame.height);
  expect(voice.y + voice.height, 'and ends above the icons').toBeLessThanOrEqual(like.y);
  await next.click();
  await expectPhoto(post.getByRole('img', { name: 'Knotless braids from the side' }));

  const menu = page.getByRole('navigation', { name: 'Mobile navigation' });
  const [name, more] = [await menu.getByText('Rankings', { exact: true }).boundingBox(), await menu.getByRole('button', { name: 'More' }).boundingBox()];
  // The last 10 pixels before More fade out.
  expect(name!.x + name!.width).toBeLessThanOrEqual(more!.x - 10);
});

// EA-261: in a low window the post page's photo was shorter than its frame, and the arrows fell under it.
test('the arrows stay on the photo of the post page in a low window', async ({ page, maker }) => {
  await addPhoto(maker);
  for (const [width, height] of [[1366, 650], [844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/post/?id=' + maker.postId);
    const photo = page.getByRole('img', { name: 'Knotless braids from the back' }).first();
    await expectPhoto(photo);
    const look = (await photo.boundingBox())!;
    const arrow = (await page.getByRole('button', { name: 'Next photo' }).boundingBox())!;
    expect(arrow.y, `low on the photo at ${width} × ${height}`).toBeGreaterThan(look.y + look.height * 0.8);
    expect(arrow.y + arrow.height, `and still on it at ${width} × ${height}`).toBeLessThanOrEqual(look.y + look.height);
  }
});

// EA-239: Matlao opens in all of Ghana, so many towns have nobody yet. The way on keeps the look.
test('a town with nobody near it leads to the same look in all of Ghana', async ({ page, maker }) => {
  await page.goto('/explore/?q=' + encodeURIComponent('braider tamale'));
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'No match in Tamale yet' })).toBeVisible();
  await main.getByRole('button', { name: 'See “braider” in all of Ghana' }).click();
  await expect(main.getByRole('link', { name: maker.service })).toBeVisible();
  await expect(main.getByRole('searchbox')).toHaveValue('braider in Ghana');
});

// On slow data the page can be read and typed in before its scripts arrive.
test('words typed before the page is ready are still searched for', async ({ page, maker }) => {
  let arrive = () => {};
  const scripts = new Promise<void>(resolve => { arrive = resolve; });
  await page.route('**/_next/static/**/*.js', async route => { await scripts; await route.continue(); });
  await page.goto('/explore/', { waitUntil: 'commit' });
  const main = page.getByRole('main');
  const search = main.getByRole('searchbox');
  await search.fill('braider osu');
  arrive();
  // The page now runs: this button only shows once it knows what was typed.
  await expect(main.getByRole('button', { name: 'Clear search' })).toBeVisible();
  await expect(search).toHaveValue('braider osu');
  await search.press('Enter');
  await expect(main.getByRole('link', { name: maker.service })).toBeVisible();
});

// Only visitors see buttons that early: a member's page is drawn once the server has said who is there.
test('a button pressed before the page is ready still counts, once', async ({ page }) => {
  let arrive = () => {};
  const scripts = new Promise<void>(resolve => { arrive = resolve; });
  await page.route('**/_next/static/**/*.js', async route => { await scripts; await route.continue(); });
  await page.goto('/shop/product/?id=sample-comb', { waitUntil: 'commit' });
  await page.getByRole('button', { name: 'Add to bag', exact: true }).first().click();
  arrive();
  const bag = page.getByRole('link', { name: 'Bag, 1 item' }).first();
  await expect(bag).toBeVisible();
  await settled(page);
  await expect(bag).toBeVisible();
});

// Someone who comes back has the app's own worker, which passes on every page they open. The other journeys block it.
test('an old link opens at its readable address, also for a visitor who comes back', async ({ browser, contextOptions, maker }) => {
  const context = await browser.newContext({ ...contextOptions, serviceWorkers: 'allow' });
  const page = await context.newPage();
  for (const visit of ['first', 'later']) {
    await page.goto('/post/?id=' + maker.postId);
    await expect(page.getByRole('heading', { name: maker.title, level: 1 }), visit).toBeVisible();
    await expect(page, visit).toHaveURL(/\/looks\//);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  }
  await context.close();
});

// On a weak connection one request can get lost. It must never cost the visitor the post (M-180).
test('a post stays when an extra part of the page does not load', async ({ page, maker }) => {
  let lost = 0;
  await page.route('**/_next/static/chunks/*.js', async route => {
    const answer = await route.fetch();
    // The shop's suggestions under a post: nice to have, and not on screen at first.
    if (!(await answer.text()).includes('Not chosen or endorsed by the creator')) return route.fulfill({ response: answer });
    lost += 1;
    return route.abort();
  });
  await page.goto('/post/?id=' + maker.postId);
  const title = page.getByRole('heading', { name: maker.title, level: 1 });
  await expect(title).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 5000)); // A pretend mouse wheel does not exist in WebKit.
  await expect.poll(() => lost).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  await expect(title).toBeVisible();
});

// Where the part matters to the person, they are told, and one press brings it back (M-180).
test('a part that did not load says so, and Try again brings it back', async ({ open, maker }) => {
  const page = await open(maker.name);
  let blocked = true;
  let arrive = () => {};
  let held: Promise<void> | null = null;
  await page.route('**/_next/static/chunks/*.js', async route => {
    const answer = await route.fetch();
    // The maker's own setting for who can see the post.
    if (blocked && (await answer.text()).includes('Anyone who has the link, signed in or not')) return route.abort();
    await held;
    return route.fulfill({ response: answer });
  });
  await page.goto('/post/?id=' + maker.postId);
  await page.getByText('Post details', { exact: true }).click();
  const note = page.getByRole('status').filter({ hasText: 'The setting for who can see this didn’t load.' });
  await expect(note).toBeVisible();
  await expect(page.getByRole('heading', { name: maker.title, level: 1 })).toBeVisible();
  blocked = false;
  await note.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(page.getByText('Who can see this post')).toBeVisible();
  await expect(note).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement !== document.body), 'focus stays at the part').toBe(true);

  // Somebody who goes on to something else while it loads keeps their place there.
  blocked = true;
  await page.reload();
  await page.getByText('Post details', { exact: true }).click();
  await expect(note).toBeVisible();
  blocked = false;
  held = new Promise(resolve => { arrive = resolve; });
  await note.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Loading…' })).toBeVisible();
  const details = page.locator('summary').filter({ hasText: 'Post details' });
  await details.focus();
  arrive();
  await expect(page.getByText('Who can see this post')).toBeVisible();
  await expect(details).toBeFocused();
});

// M-223: staff found people drawn last, long lists to scroll and places only by their whole name.
test('results have headings with numbers, and people lead when the words are a name', async ({ page, maker }) => {
  const main = page.getByRole('main');
  const headings = () => main.getByRole('heading', { level: 2 }).allTextContents().then(all => all.map(text => text.replace(/[\d+]+$/, '').trim()).filter(text => ['People', 'Services', 'Posts'].includes(text)));
  await page.goto('/explore/?q=' + encodeURIComponent(maker.name));
  await expect(main.getByRole('heading', { name: 'People 1', exact: true })).toBeVisible();
  expect(await headings()).toEqual(['People', 'Services', 'Posts']);
  await page.goto('/explore/?q=' + encodeURIComponent('braids in osu'));
  await expect(main.getByRole('heading', { name: /^Services \d/ })).toBeVisible();
  expect(await headings()).toEqual(['Services', 'Posts', 'People']);
});

test('a place and a person are found by typing the start of the name, with the keyboard alone', async ({ page, maker }) => {
  await page.goto('/explore/');
  await settled(page);
  await page.getByRole('button', { name: /^Filters/ }).click();
  const place = page.getByRole('combobox', { name: 'Post location' });
  // An old spelling leads to the one place.
  await place.fill('ashalebot');
  await expect(page.getByRole('option', { name: /^Ashaley Botwe/ })).toHaveCount(1);
  // Escape closes the list, not the filters.
  await place.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Filter posts' })).toBeVisible();
  // Pressing Apply while the list is still open applies: the dialog must not move under the press. The answer may still be on its way.
  const apply = page.getByRole('button', { name: 'Apply filters' });
  await page.route('**/api/places?**', async route => { await new Promise(done => setTimeout(done, 1200)); await route.continue(); });
  await place.fill('Osu');
  await apply.click();
  await expect(page).toHaveURL(/area=Osu/);
  await page.unroute('**/api/places?**');
  await page.getByRole('button', { name: /^Filters/ }).click();
  // Words left in the box and then taken out again are not applied.
  await expect(place).toHaveValue('Osu');
  for (const undo of ['empty', 'Escape']) {
    await place.fill('Tem');
    await page.getByLabel('Highest price, GHS').focus();
    await place.focus();
    if (undo === 'empty') await place.fill(''); else { await place.press('ArrowDown'); await place.press('Escape'); }
    await apply.click();
    if (undo === 'empty') await expect(page).not.toHaveURL(/area=/); else await expect(page).not.toHaveURL(/Tem/);
    await page.getByRole('button', { name: /^Filters/ }).click();
  }
  await place.fill('Tamal');
  await expect(page.getByRole('option', { name: /^Tamale/ }).first()).toBeVisible();
  await page.getByRole('option', { name: /^Tamale/ }).first().click();
  await place.click();
  await expect(page.getByRole('option', { name: /^All locations/ })).toBeVisible();
  // Enter on the open list keeps the choice.
  await place.press('Enter');
  await expect(place).toHaveValue('Tamale');
  await place.click();
  await apply.click();
  await expect(page).toHaveURL(/area=Tamale/);
  await page.getByRole('button', { name: /^Filters/ }).click();
  await place.fill('os');
  await expect(page.getByRole('option', { name: /^Osu/ }).first()).toBeVisible();
  await place.press('Enter');
  await expect(place).toHaveValue('Osu');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page).toHaveURL(/area=Osu/);
  await expect(page.getByRole('main').getByRole('link', { name: maker.title }).first()).toBeVisible();

  await page.goto('/');
  await settled(page);
  await page.getByRole('button', { name: /^Filters/ }).click();
  const person = page.getByRole('combobox', { name: 'Person or account' });
  await person.fill(maker.name.slice(0, -2));
  await expect(page.getByRole('option', { name: maker.name })).toBeVisible();
  await person.press('Enter');
  await expect(person).toHaveValue(maker.name);
  await page.getByRole('button', { name: 'Show feed' }).click();
  await expect(page.getByRole('article', { name: new RegExp('posted by ' + maker.name) })).toBeVisible();
  await expect(page.getByRole('button', { name: `Clear ${maker.name} filter` })).toBeVisible();
});

test('a visitor signs in from Following and comes back to it', async ({ page }) => {
  await page.goto('/');
  await settled(page);
  await page.getByRole('button', { name: 'Following', exact: true }).click();
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Follow people to see their new work here' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Browse all posts' })).toBeVisible();
  await main.getByRole('button', { name: 'Sign in' }).click();
  const visitor = unique('Yaa Visitor');
  const answer = async () => { await page.getByLabel('Who is signing in?').fill(visitor); await page.getByRole('button', { name: 'Continue' }).click(); };
  await answer();
  await sayAdult(page);
  await answer();
  await expect(page.getByRole('button', { name: 'Following', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/feed=following/);
  await main.getByRole('button', { name: 'Browse all posts' }).click();
  await expect(page).not.toHaveURL(/feed=/);
});
