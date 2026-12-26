import { expect, expectPhoto, test } from './fixtures.ts';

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
  await page.mouse.wheel(0, 5000);
  await expect.poll(() => lost).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  await expect(title).toBeVisible();
});
