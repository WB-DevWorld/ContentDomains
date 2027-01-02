import { randomUUID } from 'node:crypto';
import { accountOf, confirmIdentity, db, expect, publishLook, signIn, test, unique } from './fixtures.ts';
import { ORIGIN } from './stack/ports.mjs';

const ORGANISATION_PAGE = 'https://accesslobby.invalid/apps/connected/matlao-journeys/organization';

// A business is led to an organisation, and its owner acts for it (M-241).
test('somebody new is led to organisations, and an owner brings a salon to Matlao', async ({ page }) => {
  const salon = unique('Glow Salon');
  await signIn(page, unique('Esi') + ' of ' + salon);
  await page.getByRole('link', { name: 'Give it a page of its own' }).click();
  const panel = page.getByRole('region', { name: 'Your organisations' });
  await expect(panel).toBeInViewport();
  await expect(panel.getByRole('link', { name: /^Share or make a different one/ })).toHaveAttribute('href', ORGANISATION_PAGE);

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

test('somebody without an organisation makes one at AccessLobby and comes back to where they were', async ({ page }) => {
  // AccessLobby brings people back to Matlao's front page, whatever page they left.
  await page.route('https://accesslobby.invalid/**', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="en"><title>Stand-in</title><a href="${ORIGIN}/">Return to Matlao</a></html>` }));
  await signIn(page, unique('Abena'), '/account/');
  const panel = page.getByRole('region', { name: 'Your organisations' });
  await expect(panel.getByRole('button')).toHaveCount(0);
  await panel.getByRole('link', { name: /^Make or choose an organisation/ }).click();
  await page.waitForURL(ORGANISATION_PAGE);
  await page.getByRole('link', { name: 'Return to Matlao' }).click();
  await page.waitForURL('**/account/#organizations');
  await expect(panel).toBeInViewport();
  // Somebody who gives up there and opens another page gets that page, and nothing leads them away later.
  await panel.getByRole('link', { name: /^Make or choose an organisation/ }).click();
  await page.waitForURL(ORGANISATION_PAGE);
  await page.goto('/listings/');
  await expect(page.getByText('Is this from a salon, business or team?')).toBeVisible();
  await expect(page).toHaveURL(ORIGIN + '/listings/');
  // Only once: the front page is the front page again.
  await page.goto('/');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Feed' }).first()).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveURL(ORIGIN + '/');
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

test('an owner hides the organisation’s page, closes it and changes their mind, then it is really closed', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const salon = unique('Glow Salon'), owner = unique('Efua') + ' of ' + salon;
  await signIn(page, owner, '/account/');
  await page.getByRole('button', { name: 'Bring this organisation to Matlao' }).click();
  await expect(page.getByText(`You are acting for ${salon}, as an owner.`)).toBeVisible();
  const { rows: [account] } = await db.query("SELECT id FROM accounts WHERE kind='organization' AND display_name=$1", [salon]);
  // A page shows to visitors once it has something public.
  const collection = randomUUID();
  await db.query("INSERT INTO collections(id,account_id,name,visibility) VALUES($1,$2,'Looks','public')", [collection, account.id]);
  await publishLook(account.id, collection, randomUUID(), 'Salon look');
  const visitor = await (await browser.newContext()).newPage();
  const heading = visitor.getByRole('main').getByRole('heading', { level: 1 });
  const visit = async (title: string) => { await visitor.goto('/profile/?id=' + account.id); await expect(heading).toHaveText(title); };
  await visit(salon);

  const panel = page.getByRole('region', { name: 'This page' });
  await panel.getByRole('button', { name: 'Hide the page' }).click();
  await expect(panel.getByText('This page is hidden')).toBeVisible();
  await visit('Account deactivated');
  await panel.getByRole('button', { name: 'Show the page again' }).click();
  await expect(panel.getByRole('button', { name: 'Hide the page' })).toBeVisible();
  await visit(salon);

  const close = async () => {
    await panel.getByRole('button', { name: 'Close the page', exact: true }).click();
    await panel.getByRole('button', { name: 'Close the page in 30 days' }).click();
    await confirmIdentity(page, owner, 'Close it in 30 days');
    await expect(panel.getByText(`${salon}’s page will be closed on`)).toBeVisible();
  };
  await close();
  await visit('Account deactivated');
  await panel.getByRole('button', { name: 'Keep the page' }).click();
  await expect(panel.getByRole('button', { name: 'Hide the page' })).toBeVisible();
  await visit(salon);

  await close();
  await db.query("UPDATE account_deletions SET requested_at=now()-interval '31 days', due_at=now()-interval '1 minute' WHERE account_id=$1 AND cancelled_at IS NULL", [account.id]);
  await expect.poll(async () => (await db.query('SELECT completed_at FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL', [account.id])).rows[0].completed_at, { timeout: 80_000, intervals: [2000] }).not.toBeNull();
  // The person is still signed in, as themselves, and the organisation can start a new page.
  await page.goto('/account/');
  await expect(page.getByRole('region', { name: 'Your organisations' }).getByRole('button', { name: 'Bring this organisation to Matlao' })).toBeVisible();
  await visitor.close();
});
