import { db, expect, expectPhoto, test, unique } from './fixtures.ts';

// Page: a stylist shares one page, and a client who has never used Matlao books from it (M-202).
test('a maker copies the link to their page, and a client books a free time from it', async ({ open, page, maker }) => {
  const day = { opens: 480, closes: 1080 };
  await db.query("INSERT INTO booking_schedules(account_id,time_zone,days,finish_by_close,closed_on_holidays) VALUES($1,'Africa/Accra',$2::jsonb,true,false)",
    [maker.accountId, JSON.stringify(Object.fromEntries(Array.from({ length: 7 }, (_, weekday) => [weekday, day])))]);

  const making = await open(maker.name, '/me/');
  const card = making.getByRole('complementary', { name: 'Your page for clients' });
  // Safari's engine has no such permission to give, so there the test listens to what the page copies.
  const chromium = making.context().browser()!.browserType().name() === 'chromium';
  if (chromium) await making.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  else await making.evaluate(() => { let copied = ''; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { copied = text; }, readText: async () => copied } }); });
  await card.getByRole('button', { name: 'Copy link' }).click();
  await expect(card.getByText('Link copied.')).toBeVisible();
  const link = await making.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/\/people\/efua-maker-[^/]+\/\?book=/);

  // The client has no account yet: looks, prices, free times and the maker's name are there at once.
  await page.goto(link);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: maker.name, level: 1 })).toBeVisible();
  await expect(main.getByText(/^Next free time/).first()).toBeVisible();
  await expectPhoto(main.getByRole('img', { name: 'Knotless braids from the back' }).first());
  await expect(main.getByText('GH₵400', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Services and prices' }).click();
  await expect(main.getByRole('heading', { name: 'Services and prices' })).toBeInViewport();
  const times = main.getByRole('group', { name: 'Next free times for ' + maker.service });
  await expect(times.getByRole('link')).toHaveCount(3);
  const booking = await times.getByRole('link').first().getAttribute('href');

  // Signed in, the chosen time is already filled in, and the booking counts as the maker's own client.
  const client = await open(unique('Abena Client'), booking!);
  await expect(client.getByText(/^that time is free/i)).toBeVisible();
  await client.getByRole('checkbox', { name: /not refundable/i }).check();
  await client.getByRole('button', { name: /^pay .*fee/i }).click();
  await client.getByRole('button', { name: /simulate paying/i }).click();
  await expect(client.getByRole('heading', { name: /booking sent/i })).toBeVisible();
  const { rows } = await db.query('SELECT via_seller_link,starts_at FROM bookings WHERE seller_account_id=$1', [maker.accountId]);
  expect(rows).toHaveLength(1);
  expect(rows[0].via_seller_link).toBe(true);
  expect(rows[0].starts_at.toISOString()).toBe(new URL(booking!, 'http://matlao').searchParams.get('at'));

  // That time is gone from the page for the next visitor, and the maker's share was counted.
  await page.goto(link);
  await expect(times.getByRole('link').first()).toBeVisible();
  expect(await times.getByRole('link').first().getAttribute('href')).not.toBe(booking);
  await expect.poll(async () => (await db.query("SELECT 1 FROM analytics_events WHERE name='profile_shared' AND account_id=$1", [maker.accountId])).rows.length).toBe(1);
});

// Found in staff testing: a very long description filled the profile.
test('a long description stays short until it is opened, and the keyboard keeps its place', async ({ open, maker }) => {
  await db.query('UPDATE content_offerings SET description=$2 WHERE id=$1', [maker.serviceId, 'Braids of every kind.\n\n' + 'Small, neat and light. '.repeat(500) + 'The very end.']);
  const page = await open(unique('Abena Client'), '/profile/?id=' + maker.accountId);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const words = page.getByText('Braids of every kind.');
    const more = page.getByRole('button', { name: /^Read more about/ });
    await more.focus();
    expect((await words.boundingBox())!.height).toBeLessThan(140);
    await page.keyboard.press('Enter');
    const less = page.getByRole('button', { name: /^Show less about/ });
    await expect(less).toBeFocused();
    await expect(less).toHaveAttribute('aria-expanded', 'true');
    expect((await words.boundingBox())!.height).toBeGreaterThan(1000);
    await page.keyboard.press('Enter');
    await expect(more).toBeFocused();
    await expect(more).toBeInViewport();
  }
});

// Found in staff testing: the menu stayed open.
test('the profile menu closes on a press beside it, on Escape and when the keyboard moves on', async ({ open, maker, browserName }) => {
  const page = await open(unique('Abena Client'), '/profile/?id=' + maker.accountId);
  const button = page.getByRole('button', { name: 'More for ' + maker.name });
  const menu = page.getByRole('group', { name: 'Actions for ' + maker.name });
  await button.click();
  await expect(menu).toBeVisible();
  await page.getByRole('heading', { name: maker.name, level: 1 }).click();
  await expect(menu).toBeHidden();
  await button.click();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
  await button.press('Enter');
  await expect(menu).toBeVisible();
  // Forwards past the last choice, and backwards. Safari's engine doesn't move backwards from the button while the menu is open (EA-324).
  if (browserName === 'webkit') for (let press = 0; press < 3; press++) await page.keyboard.press('Tab');
  else await page.keyboard.press('Shift+Tab');
  await expect(menu).toBeHidden();
  await expect(button).not.toBeFocused();
});
