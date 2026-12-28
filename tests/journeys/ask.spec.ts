import { expect, test, unique } from './fixtures.ts';

// Ask: a member asks about a look, the maker answers, and the member reads the answer.
test('a member asks a maker about a look and gets an answer', async ({ open, maker }) => {
  const client = unique('Adjoa Client');
  const question = 'Can you do this on short hair?';
  const answer = 'Yes. Please wash and blow it out first.';

  const asking = await open(client, `/post/?id=${maker.postId}#services`);
  await asking.getByRole('tab', { name: /services/i }).click();
  await asking.getByRole('button', { name: /^(enquire|ask)/i }).first().click();
  await asking.getByRole('textbox', { name: new RegExp(maker.name) }).fill(question);
  await asking.getByRole('button', { name: /^send/i }).click();
  await expect(asking.getByRole('status').filter({ hasText: /sent/i })).toBeVisible();

  const making = await open(maker.name, '/activity/?tab=enquiries');
  await making.getByRole('main').getByText(client).first().click();
  await expect(making.getByText(question).last()).toBeVisible();
  await making.getByRole('textbox').last().fill(answer);
  await making.getByRole('button', { name: /send/i }).click();
  await expect(making.getByRole('textbox').last()).toHaveValue('');
  await expect(making.getByText(answer).last()).toBeVisible();

  await asking.goto('/activity/?tab=enquiries');
  await asking.getByRole('main').getByText(maker.name).first().click();
  await expect(asking.getByText(answer).last()).toBeVisible();
});
