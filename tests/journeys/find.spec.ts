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
