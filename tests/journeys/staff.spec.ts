import { accountOf, addVoiceNote, db, expect, giveRole, test, unique } from './fixtures.ts';

// Staff: changes that touch money or a member's plan do what the page says (M-196).
test('a plan request that waited too long is not approved over what the member paid for', async ({ open }) => {
  const [member, asking, second] = ['Efua Member', 'Ama Admin', 'Kofi Admin'].map(unique);
  await (await open(member)).context().close();
  const [first, other] = [await open(asking), await open(second)];
  await giveRole(asking, 'admin'); await giveRole(second, 'admin');
  await first.goto('/admin/users/?q=' + encodeURIComponent(member));
  await first.getByLabel(`Plan for ${member}`).selectOption('Basic');
  await first.getByLabel('Reason for the plan change').fill('Promised at the market');
  await first.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(first.getByText(/Another admin approves it in Requests/)).toBeVisible();

  await other.goto('/admin/requests/');
  const request = other.getByRole('listitem').filter({ hasText: member });
  await expect(request.getByRole('button', { name: 'Approve' })).toBeEnabled();
  // Meanwhile the member buys a higher plan. The page still shows the old one.
  const id = await accountOf(member);
  await db.query("UPDATE accounts SET plan='Max' WHERE id=$1", [id]);
  await request.getByRole('button', { name: 'Approve' }).click();
  await expect(request.getByText(/It is on Max now/)).toBeVisible();
  await other.reload();
  await expect(request.getByRole('button', { name: 'Approve' })).toBeDisabled();
  expect((await db.query('SELECT plan FROM accounts WHERE id=$1', [id])).rows[0].plan).toBe('Max');
});

test('a price typed with a comma is refused beside the box, never saved as another price', async ({ open }) => {
  const name = unique('Esi Admin');
  const page = await open(name);
  await giveRole(name, 'admin');
  await page.goto('/admin/plans/');
  const price = page.getByRole('textbox', { name: 'Basic monthly price', exact: true });
  const saved = await price.inputValue();
  await price.fill('12,50');
  await expect(page.getByText('Use a point: 12.50')).toBeVisible();
  await page.getByRole('button', { name: 'Save prices and allowances' }).click();
  await expect(price).toBeFocused();
  await expect(page.getByText('Prices and allowances saved.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo changes' }).click();
  await expect(price).toHaveValue(saved);
  await expect(page.getByText('Use a point: 12.50')).toHaveCount(0);
});

test('staff write down the words of a voice note, and after three failed attempts read why the AI writer stops', async ({ open, page, maker }) => {
  await addVoiceNote(maker);
  await db.query("UPDATE posts SET narration_transcript=NULL,article_status='needs_staff',processing_message='The voice note does not say enough.' WHERE id=$1", [maker.postId]);
  for (let i = 0; i < 3; i++) await db.query(`INSERT INTO article_runs(post_id,outcome,transcribe_provider,transcribe_model,writer_provider,writer_model,audio_seconds,input_tokens,output_tokens,estimated_cost_usd)
    VALUES($1,'review','openai','gpt-transcribe','anthropic','claude-opus-5-5',0,900,300,0.02)`, [maker.postId]);
  const name = unique('Yaa Moderator');
  const staff = await open(name);
  await giveRole(name, 'moderator');
  await staff.goto('/post/?id=' + maker.postId);
  await staff.getByRole('button', { name: 'Article and keywords (staff)' }).click();
  await expect(staff.getByText(/tried three times/)).toBeVisible();
  await expect(staff.getByRole('button', { name: /Regenerate article|Write it anyway/ })).toBeDisabled();
  await expect(staff.getByText('AI attempts (3)')).toBeVisible();
  await staff.getByLabel('Words of the voice note').fill('I did these braids at home on Sunday, and they took four hours.');
  await staff.getByRole('button', { name: 'Add transcript' }).click();
  await expect(staff.getByText('Transcript added. It shows on the post now.')).toBeVisible();
  await expect(staff.getByRole('button', { name: 'Write it anyway' })).toBeEnabled();

  await page.goto('/post/?id=' + maker.postId);
  await expect(page.getByRole('region', { name: 'In their own words' }).getByText(/took four hours/)).toBeVisible();
});
