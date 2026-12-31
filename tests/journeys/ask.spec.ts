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

  // The notice opens this conversation. On a phone the list steps aside, and comes back with the message no longer new.
  const making = await open(maker.name, '/activity/?tab=enquiries&box=sent');
  await expect(making.getByText('Enquiries you send will appear here.')).toBeVisible();
  await making.getByRole('link', { name: 'Received', exact: true }).click();
  const row = making.getByRole('link', { name: 'Received from ' + client });
  await expect(row).toContainText('New message');
  await making.getByRole('link', { name: 'Updates' }).click();
  await making.getByRole('article').filter({ hasText: client }).getByRole('link', { name: 'Open the conversation' }).click();
  await expect(making.getByText(question).last()).toBeVisible();
  await expect(making.getByText('Received from ' + client).last()).toBeVisible();
  await expect(making.getByRole('heading', { level: 2 })).toBeFocused();
  await making.getByRole('link', { name: 'Back to your enquiries' }).click();
  await expect(row).toBeVisible();
  await expect(row).not.toContainText('New message');
  await making.goto('/activity/');
  await expect(making.getByRole('article').filter({ hasText: client }).getByRole('button', { name: 'Mark read' })).toHaveCount(0);
  await making.goBack();
  await row.click();
  await expect(making.getByText(question).last()).toBeVisible();
  await making.getByRole('textbox').last().fill(answer);
  await making.getByRole('button', { name: /send/i }).click();
  await expect(making.getByRole('textbox').last()).toHaveValue('');
  await expect(making.getByText(answer).last()).toBeVisible();

  await asking.goto('/activity/?tab=enquiries');
  await asking.getByRole('link', { name: 'Sent to ' + maker.name }).click();
  await expect(asking.getByText(answer).last()).toBeVisible();
});
