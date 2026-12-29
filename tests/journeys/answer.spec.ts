import { accountOf, db, expect, giveRole, test, unique } from './fixtures.ts';

// M-215: what members and visitors write is counted where staff start, and danger comes first.
test('staff see on the Overview that somebody wrote, and answer the safety message first', async ({ open }) => {
  const [first, danger] = [unique('Abena Asks'), unique('Yaa Worried')];
  const [question, threat] = [unique('How do I change my cover photo?'), unique('Somebody uses my photo to ask for money.')];
  for (const [person, topic, words] of [[first, 'other', question], [danger, 'safety', threat]]) {
    const page = await open(person, '/help/contact/');
    await page.getByLabel('What is it about?').selectOption(topic);
    await page.getByLabel('What happened?').fill(words);
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByText(/MT-[2-9A-Z]{6}/).first()).toBeVisible();
    await page.context().close();
  }
  // The person who wrote first pays most: the other message still stands above it.
  await db.query("UPDATE accounts SET plan='Ultra' WHERE id=$1", [await accountOf(first)]);

  const staff = unique('Esi Moderator');
  const page = await open(staff);
  await giveRole(staff, 'moderator');
  await page.goto('/admin/');
  const waiting = page.getByRole('region', { name: 'Needs a decision' }).getByRole('link');
  await expect(waiting.first()).toHaveText(/Safety messages to answer/);
  await expect(waiting.filter({ hasText: 'Other messages to answer' })).toBeVisible();
  await waiting.first().click();

  const message = (words: string) => page.getByRole('listitem').filter({ hasText: words });
  const [above, below] = [message(threat), message(question)];
  await expect(below).toBeVisible();
  expect((await above.boundingBox())!.y).toBeLessThan((await below.boundingBox())!.y);
  await above.getByRole('textbox').fill('Do not pay. We are looking at that account now.');
  await above.getByRole('button', { name: 'Send answer' }).click();
  await expect(above).toHaveCount(0);
  await page.goto('/admin/');
  await expect(waiting.filter({ hasText: /^\d+Messages to answer/ })).toBeVisible();
  await expect(waiting.filter({ hasText: 'Safety messages' })).toHaveCount(0);
});

test('shop staff answer a message about an order, and see no other message', async ({ open }) => {
  const [buyer, asks, secret] = [unique('Kofi Buyer'), unique('I want to return the comb.'), unique('A private question for Matlao.')];
  const page = await open(buyer, '/help/contact/');
  for (const [topic, words] of [['orders', asks], ['privacy', secret]]) {
    await page.getByLabel('What is it about?').selectOption(topic);
    await page.getByLabel('What happened?').fill(words);
    await page.getByRole('button', { name: 'Send message' }).click();
    await page.getByRole('button', { name: 'Send another message' }).click();
  }
  const staff = unique('Sena Returns');
  const desk = await open(staff);
  await giveRole(staff, 'shop');
  await desk.goto('/admin/');
  await desk.getByRole('region', { name: 'Needs a decision' }).getByRole('link', { name: /Messages to answer/ }).click();
  const message = desk.getByRole('listitem').filter({ hasText: asks });
  await expect(message).toBeVisible();
  await desk.getByRole('button', { name: 'All', exact: true }).click();
  await expect(message).toBeVisible();
  await expect(desk.getByText(secret)).toHaveCount(0);
  await message.getByRole('textbox').fill('Send it back within 7 days.');
  await message.getByRole('button', { name: 'Send answer' }).click();
  await expect(message.getByText('Answered', { exact: true })).toBeVisible();
  await page.goto('/help/contact/');
  await expect(page.getByText('Send it back within 7 days.')).toBeVisible();
});
