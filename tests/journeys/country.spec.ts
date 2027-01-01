import { expect, test, unique } from './fixtures.ts';

// Home is not always Ghana: numbers and places follow the country somebody lives in (M-236).
test('a member in Kenya writes a number as at home and finds their neighbourhood', async ({ open }) => {
  const page = await open(unique('Wanjiru Member'), '/account/');
  await page.getByRole('listitem').filter({ hasText: 'Country and currency' }).getByRole('button', { name: 'Change' }).click();
  await page.getByRole('combobox', { name: 'Country' }).selectOption('KE');
  await expect(page.getByRole('combobox', { name: 'Country' })).toHaveValue('KE');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();

  await page.goto('/account/');
  await page.getByRole('button', { name: 'Invite on WhatsApp' }).click();
  const number = page.getByLabel('Their WhatsApp number');
  await expect(number).toHaveAttribute('placeholder', '0712 345 678');
  await page.getByLabel('Their name').fill('Sample Friend');
  await number.fill('0712 000 001');
  await page.context().route('https://wa.me/**', route => route.fulfill({ contentType: 'text/html', body: '<title>WhatsApp</title>' }));
  const [opened] = await Promise.all([page.context().waitForEvent('page'), page.getByRole('button', { name: 'Open WhatsApp to send' }).click()]);
  await opened.waitForURL('https://wa.me/254712000001**');
  await opened.close();

  await page.goto('/offerings/');
  await page.getByRole('button', { name: 'Add a product or service' }).click();
  await expect(page.getByRole('combobox', { name: 'Country' })).toHaveValue('KE');
  await page.getByLabel(/town, neighbourhood or area/i).fill('Westlands');
  await page.getByRole('list', { name: 'Matching places' }).getByRole('button', { name: /Westlands.*Nairobi/ }).first().click();
  await expect(page.getByText('Nairobi · Kenya')).toBeVisible();
});
