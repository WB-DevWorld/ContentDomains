import { randomUUID } from 'node:crypto';
import { accountOf, db, expect, test, unique } from './fixtures.ts';

// Provider: somebody puts a service of their own on a post they did not make. It stands apart from the author's
// own service, in the feed and on the post, and leads to the provider (M-037, M-220).
test('a provider adds their service to somebody else’s post, people find it apart from the author’s, and it comes off again', async ({ open, page, maker }) => {
  const name = unique('Akosua Braider');
  const service = unique('Box braids');
  const providing = await open(name, `/post/?id=${maker.postId}#services`);

  // On Free the page says from which plan.
  await providing.getByRole('button', { name: 'Add my service to this post' }).click();
  await expect(providing.getByText('From Plus, you can show your own service on other people’s posts.')).toBeVisible();
  const account = await accountOf(name);
  const [offering, elsewhere] = [randomUUID(), (await db.query("SELECT id FROM places WHERE name='Madina' AND status='approved' LIMIT 1")).rows[0].id];
  await db.query("UPDATE accounts SET plan='Plus' WHERE id=$1", [account]);
  await db.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,price_minor,price_currency)
    VALUES($1,$2,$3,'journey','service',$4,'Parted by hand.',$5,30000,'GHS')`, [offering, account, offering, service, elsewhere]);
  await db.query('INSERT INTO offering_areas(offering_id,place_id) VALUES($1,$2)', [offering, elsewhere]);
  await providing.reload();
  await providing.getByRole('button', { name: 'Add my service to this post' }).click();
  await expect(providing.getByRole('radio', { name: new RegExp(service) })).toBeChecked();
  await providing.getByLabel('How does it fit this post?').fill('I braid this style every week.');
  await providing.getByRole('button', { name: 'Add my service', exact: true }).click();
  // It stays and has the keyboard after the list is read again, when the button is gone.
  await expect(providing.getByRole('link', { name: new RegExp(service) })).toBeVisible();
  await expect(providing.getByText('Your service is on this post now.')).toBeFocused();
  await expect(providing.getByRole('button', { name: 'Add my service to this post' })).toHaveCount(0);

  // In the feed: the author's own service as before, and one line of words for the others, which opens the post.
  await page.goto('/');
  const card = page.locator('#post-' + maker.postId);
  await expect(card.getByRole('link', { name: maker.service })).toContainText('By ' + maker.name);
  await card.getByRole('link', { name: 'Similar services from ' + name }).click();
  const services = page.getByRole('region', { name: 'Products and services' });
  await expect(services.getByRole('article', { name: new RegExp(maker.service) })).toBeVisible();
  const line = services.getByRole('link', { name: new RegExp(service) });
  await expect(line).toContainText('Service from ' + name);
  await line.click();
  const sheet = page.getByRole('dialog', { name: service });
  await expect(sheet.getByText(name + ' added this to ' + maker.name + '’s post. The photos there may not be their work.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();

  // The author hears of it; the provider takes it off.
  const author = await open(maker.name, '/activity/');
  await expect(author.getByText(name + ' added a service to your post').first()).toBeVisible();
  await providing.getByRole('link', { name: new RegExp(service) }).click();
  await providing.getByRole('button', { name: 'Take your service off this post' }).click();
  await providing.getByRole('button', { name: 'Take it off', exact: true }).click();
  await expect(providing.getByRole('button', { name: 'Add my service to this post' })).toBeVisible();
  await expect(providing.getByText('Your service is off this post.')).toBeFocused();
  await page.goto('/');
  await expect(card).toBeVisible();
  await expect(card.getByText('Similar services from')).toHaveCount(0);
});
