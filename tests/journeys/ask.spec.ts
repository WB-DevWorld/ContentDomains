import { db, expect, test, unique } from './fixtures.ts';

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

test('after a first message Matlao offers notifications once, and asks the browser only after a press', async ({ open, maker }) => {
  const client = unique('Esi Client');
  const page = await open(client, `/profile/?id=${maker.accountId}`);
  // The test browser refuses notifications and has no push service, so the device's own answers are stand-ins; everything on Matlao is real.
  await page.addInitScript(() => {
    // Safari on an iPhone has neither of these in a tab; the page then offers the Home Screen instead.
    (window as any).Notification ??= class {}; (window as any).PushManager ??= class {};
    let permission = 'default';
    Object.defineProperty(Notification, 'permission', { get: () => permission });
    Notification.requestPermission = async () => { if (!navigator.userActivation.isActive) throw new Error('asked without a press'); return permission = 'granted'; };
    const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/journey-' + crypto.randomUUID(), toJSON() { return { endpoint: this.endpoint, keys: (window as any).journeyKeys }; } };
    Object.defineProperty(navigator, 'serviceWorker', { value: Object.assign(new EventTarget(), {
      getRegistration: async () => undefined, getRegistrations: async () => [], register: async () => { throw new Error('none'); },
      ready: Promise.resolve({ pushManager: { subscribe: async () => subscription } }),
    }) });
  });
  const keys = await page.evaluate(async () => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const text = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return { p256dh: text(new Uint8Array(await crypto.subtle.exportKey('raw', (pair as CryptoKeyPair).publicKey))), auth: text(crypto.getRandomValues(new Uint8Array(16))) };
  });
  await page.addInitScript(value => { (window as any).journeyKeys = value; }, keys);
  // This server has no key to seal its own push identity with.
  await page.route('**/api/push/key', route => route.fulfill({ json: { publicKey: keys.p256dh } }));
  const offer = page.getByRole('region', { name: 'Notifications' });
  const ask = async () => {
    await page.goto(`/profile/?id=${maker.accountId}`);
    await expect(offer).toHaveCount(0);
    await page.getByRole('button', { name: /^ask a question/i }).first().click();
    await page.getByRole('button', { name: /^send/i }).click();
    await expect(page.getByRole('status').filter({ hasText: /sent to/i })).toBeVisible();
  };
  await ask();
  await expect(offer).toContainText('Want to know when they reply?');
  await offer.getByRole('button', { name: 'Turn on notifications' }).click();
  await expect(page.getByText('Notifications are on for this device.')).toBeFocused();
  expect((await db.query('SELECT count(*)::int AS n FROM push_subscriptions s JOIN identities i ON i.account_id=s.account_id WHERE i.display_name=$1', [client])).rows[0].n).toBe(1);
  // Once only, also when the device forgets that they were on.
  const reads: string[] = [];
  page.on('request', request => { if (request.url().endsWith('/api/notification-settings')) reads.push(request.url()); });
  await ask();
  await page.waitForTimeout(1000); // Nothing marks the end of an offer that does not come.
  expect(reads, 'nothing is read again').toEqual([]);
  await expect(offer).toHaveCount(0);
});
