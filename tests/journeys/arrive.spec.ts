import { expect, test, unique } from './fixtures.ts';

// A link to a part of a page ends at that part, also when the part or what stands above it comes late (M-222).
const PARTS = [
  ['/account/#invite', 'Bring the people whose style you love'],
  ['/account/#settings', 'Settings'],
  ['/account/#blocked', 'Blocked accounts'],
  ['/account/#your-data', 'Your data'],
  ['/activity/#notification-settings', 'Notifications'],
] as const;

test('links to a part of a page arrive there, from a menu and by address, on a slow connection', async ({ open, browserName }) => {
  test.slow();
  const member = await open(unique('Adjoa Arrives'));
  await member.route(/\/api\/(invites|contacts|my\/posts|organizations|blocks|account\/|notification-settings)/, async route => { await new Promise(done => setTimeout(done, 1200)); await route.continue(); });
  const seen = async (name: string, where: string) => {
    const title = member.getByRole('main').getByRole('heading', { name, exact: true });
    await expect(title, where).toBeInViewport({ ratio: 1, timeout: 8000 });
    // And it stays there once everything has loaded: near the top, below the bar.
    await member.waitForTimeout(2500);
    await expect(title, where + ', later').toBeInViewport({ ratio: 1 });
    expect((await title.boundingBox())!.y, where).toBeLessThan(400);
  };
  for (const [address, name] of PARTS) {
    await member.goto('/help/');
    await member.goto(address);
    await seen(name, 'by address ' + address);
  }
  await member.goto('/help/');
  await member.getByRole('banner').locator('details summary').click();
  await member.getByRole('banner').getByRole('link', { name: /^Invite friends/ }).click();
  await member.waitForURL(/#invite$/);
  await seen('Bring the people whose style you love', 'from the menu');
  // The person decides where to be: the page does not pull them back.
  await member.goto('/help/');
  await member.goto('/account/#your-data');
  await expect(member.locator('#your-data')).toBeInViewport();
  // An iPhone has no wheel, so there a finger moves the page.
  if (browserName === 'webkit') await member.evaluate(() => { document.body.dispatchEvent(new Event('touchmove', { bubbles: true })); scrollBy(0, -3000); });
  else await member.mouse.wheel(0, -3000);
  await member.waitForTimeout(1500);
  expect(await member.evaluate(() => scrollY)).toBeLessThan(400);
});
