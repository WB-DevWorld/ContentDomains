import { accountOf, confirmIdentity, db, expect, signIn, test, unique } from './fixtures.ts';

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

test('a salon that began as a profile becomes its organisation’s page and keeps its address and followers', async ({ page }) => {
  const salon = unique('Glow Salon'), owner = unique('Adwoa') + ' of ' + salon, fan = unique('Yaa');
  await signIn(page, fan);
  const fanAccount = await accountOf(fan);
  await page.context().clearCookies();
  await signIn(page, owner, '/account/');
  const before = await accountOf(owner), handle = 'glow_' + before.slice(0, 8);
  await db.query('UPDATE accounts SET handle=$2 WHERE id=$1', [before, handle]);
  await db.query('INSERT INTO account_follows(follower_account_id,followee_account_id) VALUES($1,$2)', [fanAccount, before]);

  const panel = page.getByRole('region', { name: 'Your organisations' });
  // They opened the organisation first and found an empty page. That one gives way.
  await panel.getByRole('button', { name: 'Bring this organisation to Matlao' }).click();
  await expect(page.getByText(`You are acting for ${salon}, as an owner.`)).toBeVisible();
  await page.getByRole('button', { name: 'Return to my own account' }).click();
  await panel.getByRole('button', { name: /^Use my profile as its page/ }).click();
  const hand = page.getByRole('region', { name: 'Make your profile the page of ' + salon });
  await expect(hand).toContainText(`The address @${handle} and 1 follower.`);
  await hand.getByLabel('Your name on your new personal profile').fill('Adwoa Mensah');
  await hand.getByRole('button', { name: 'Hand over my profile' }).click();
  await confirmIdentity(page, owner, 'Hand it over');
  await expect(page.getByText(`You are acting for ${salon}, as an owner.`)).toBeVisible();
  const { rows } = await db.query('SELECT kind,display_name,handle FROM accounts WHERE id=$1', [before]);
  expect(rows).toEqual([{ kind: 'organization', display_name: salon, handle }]);

  await page.getByRole('button', { name: 'Return to my own account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Adwoa Mensah' })).toBeVisible();
  expect(await accountOf(owner)).not.toBe(before);
});
