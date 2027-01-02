import { db, expect, signIn, test, unique } from './fixtures.ts';

// A business is led to an organisation, and its owner acts for it (M-241).
test('somebody new is led to organisations, and an owner brings a salon to Matlao', async ({ page }) => {
  const salon = unique('Glow Salon');
  await signIn(page, unique('Esi') + ' of ' + salon);
  await page.getByRole('link', { name: 'Give it a page of its own' }).click();
  const panel = page.getByRole('region', { name: 'Your organisations' });
  await expect(panel).toBeInViewport();
  await expect(panel.getByRole('link', { name: /^Create one in AccessLobby/ })).toHaveAttribute('href', 'https://accesslobby.invalid/contexts');

  await page.goto('/listings/');
  await expect(page.getByText('Is this from a salon, business or team?')).toBeVisible();
  await page.goto('/plans/?for=businesses');
  await expect(page.getByText('Paying for a business?')).toBeVisible();

  await page.goto('/account/#organizations');
  await panel.getByRole('button', { name: 'Bring this organisation to Matlao' }).click();
  await expect(page.getByText(`You are acting for ${salon}, as an owner.`)).toBeVisible();
  const { rows } = await db.query("SELECT plan FROM accounts WHERE kind='organization' AND display_name=$1", [salon]);
  expect(rows).toEqual([{ plan: 'Free' }]);
  await page.goto('/listings/');
  await expect(page.getByRole('button', { name: 'Add a product or service' })).toBeVisible();
  await expect(page.getByText('Is this from a salon, business or team?')).toHaveCount(0);

  await page.getByRole('button', { name: 'Return to my own account' }).click();
  await expect(page.getByRole('region', { name: 'Your organisations' }).getByRole('button', { name: 'Act for this organisation' })).toBeVisible();
});

test('somebody without an organisation is told where to make one', async ({ page }) => {
  await signIn(page, unique('Abena'), '/account/');
  const panel = page.getByRole('region', { name: 'Your organisations' });
  await expect(panel).toContainText('No organisation yet?');
  await expect(panel.getByRole('button')).toHaveCount(0);
});
