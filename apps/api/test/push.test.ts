import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createDecipheriv, createECDH, createHmac, createPublicKey, randomBytes, randomUUID, verify } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { allowedEndpoint, encryptPayload, newIdentityKeys, identityFrom, vapidHeader } from '../dist/push/web-push.js';
import { linkFor } from '../dist/push/notification-link.js';
import { plan, messageFor, digestFor, readPushSettings, parsePushSettings, hiddenKinds, groupOf, isQuiet, parsePushRules, readPushRules, DEFAULT_PUSH_RULES, DEFAULT_PUSH_SETTINGS } from '../dist/push/push-policy.js';
import { deliverPushes, pushIdentity } from '../dist/push/push-delivery.js';
import { PushService } from '../dist/push/push.service.js';

const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const env = { MATLAO_SETTINGS_ENCRYPTION_KEY: randomBytes(32).toString('base64'), APP_ORIGIN: 'https://staging.matlao.com' } as NodeJS.ProcessEnv;
const member = randomUUID();
const quietMember = randomUUID();

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0009_post_drafts.sql', '0063_post_details_v10.sql', '0010_account_profiles.sql', '0011_lookup_indexes.sql', '0012_owner_deletion.sql', '0013_article_edits.sql', '0014_article_settings.sql', '0015_moderation.sql', '0016_article_keywords.sql', '0182_transcript_versions.sql', '0017_managed_accounts.sql', '0018_live_first_articles.sql', '0019_moderation_more.sql', '0020_offering_reviews.sql', '0021_organisation_accounts.sql', '0022_seed_import.sql', '0023_media_sources.sql', '0024_small_renditions.sql', '0025_ai_controls.sql', '0026_keyword_research.sql', '0027_attachments_collection_privacy.sql', '0028_owner_deletion_more.sql', '0031_share_lists_domain_rankings.sql', '0033_audio_waveforms.sql', '0034_featured_members.sql', '0041_push_notifications.sql', '0043_write_limits.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0076_member_country.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  await pg.exec(await readFile(new URL('../migrations/0113_sign_in_devices.sql', import.meta.url), 'utf8'));
  for (const [id, name] of [[member, 'Push test member'], [quietMember, 'Push test quiet member']]) await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [id, name]);
});
after(async () => { await pg.close(); });

const b64u = (value: Buffer) => value.toString('base64url');
const hmac = (key: Buffer, data: Buffer) => createHmac('sha256', key).update(data).digest();

/** The browser side of RFC 8291, to prove the message can be read with the subscription's keys. */
function decrypt(body: Buffer, ua: ReturnType<typeof createECDH>, authSecret: Buffer) {
  const salt = body.subarray(0, 16);
  const idlen = body.readUInt8(20);
  const asPublic = body.subarray(21, 21 + idlen);
  const shared = ua.computeSecret(asPublic);
  const ikm = hmac(hmac(authSecret, shared), Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'binary')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'binary')).subarray(0, 12);
  const sealed = body.subarray(21 + idlen);
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(sealed.subarray(sealed.length - 16));
  const plain = Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - 16)), decipher.final()]);
  assert.equal(plain[plain.length - 1], 2, 'last record delimiter');
  return plain.subarray(0, plain.length - 1).toString();
}

function browser() {
  const ua = createECDH('prime256v1'); ua.generateKeys();
  const authSecret = randomBytes(16);
  return { ua, authSecret, keys: { p256dh: b64u(ua.getPublicKey()), auth: b64u(authSecret) } };
}

test('a push message can be read only with the subscription keys', () => {
  const device = browser();
  const body = encryptPayload(device.keys, Buffer.from(JSON.stringify({ title: 'Hello' })));
  assert.equal(body.readUInt32BE(16), 4096);
  assert.deepEqual(JSON.parse(decrypt(body, device.ua, device.authSecret)), { title: 'Hello' });
  const stranger = browser();
  assert.throws(() => decrypt(body, stranger.ua, stranger.authSecret));
});

test('the VAPID token is signed by the server key for the push service only', () => {
  const keys = newIdentityKeys();
  const identity = identityFrom(keys.publicKey, keys.privateKeyPem, 'https://matlao.com');
  const header = vapidHeader(identity, 'https://fcm.googleapis.com/fcm/send/abc', Date.UTC(2026, 11, 12));
  const [, token, key] = header.match(/^vapid t=([^,]+), k=(.+)$/)!;
  assert.equal(key, keys.publicKey);
  const [h, c, s] = token!.split('.');
  const claims = JSON.parse(Buffer.from(c!, 'base64url').toString());
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.equal(claims.sub, 'https://matlao.com');
  const raw = Buffer.from(keys.publicKey, 'base64url');
  const publicKey = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(raw.subarray(1, 33)), y: b64u(raw.subarray(33)) }, format: 'jwk' });
  assert.equal(verify('sha256', Buffer.from(h + '.' + c), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s!, 'base64url')), true);
});

test('only browser push services are contacted', () => {
  for (const ok of ['https://fcm.googleapis.com/fcm/send/x', 'https://web.push.apple.com/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) assert.equal(allowedEndpoint(ok), true, ok);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://user:pw@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://169.254.169.254/']) assert.equal(allowedEndpoint(bad), false, bad);
});

const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 11, 12, hour, minute));
const item = (kind: string, created: Date, id = randomUUID()) => ({ id, kind, title: kind + ' title', body: 'body', postId: null, eventKey: `${kind}:${id}`, createdAt: created });

test('quiet hours, the daily limit, follower summaries and switched-off groups', () => {
  const settings = DEFAULT_PUSH_SETTINGS;
  assert.equal(plan([item('comment', at(12))], settings, at(12, 1), 0).send.length, 1);
  // 10 PM to 7 AM Accra: nothing is sent, and nothing is dropped either.
  const night = plan([item('comment', at(22, 30))], settings, at(23), 0);
  assert.deepEqual([night.send.length, night.skip.length], [0, 0]);
  assert.equal(plan([item('reply', at(6))], settings, at(7, 5), 0).send.length, 1);
  // Followers wait for 7 PM.
  assert.equal(plan([item('follow', at(9))], settings, at(12), 0).digest.length, 0);
  assert.equal(plan([item('follow', at(9))], settings, at(19, 1), 0).digest.length, 1);
  // At most 5 a day.
  const capped = plan([item('comment', at(12))], settings, at(12, 1), 5);
  assert.deepEqual([capped.send.length, capped.skip.length], [0, 1]);
  // Older than a day, or a group the member switched off: dropped.
  assert.equal(plan([item('comment', new Date(at(12).getTime() - 25 * 3600e3))], settings, at(12), 0).skip.length, 1);
  assert.equal(plan([item('post_published', at(12))], { ...settings, updates: false }, at(12, 1), 0).skip.length, 1);
  assert.equal(messageFor([item('comment', at(12)), item('reply', at(12, 1))]).title, '2 new updates on Matlao');
  assert.equal(digestFor([item('follow', at(9)), item('follow', at(10))]).title, '2 new followers');
  assert.equal(digestFor([item('follow', at(9)), item('like', at(10)), item('like', at(11))]).title, 'A new follower and 2 likes');
  // Likes wait for the 7 PM summary too.
  assert.equal(plan([item('like', at(9))], settings, at(12), 0).digest.length, 0);
  assert.equal(plan([item('like', at(9))], settings, at(19, 1), 0).digest.length, 1);
  // Earlier stored names carry over; unknown names are ignored when read and refused when saved.
  assert.deepEqual(readPushSettings({ replies: false, followers: false, nonsense: 1 }), { ...DEFAULT_PUSH_SETTINGS, comments: false, follows: false });
  assert.throws(() => parsePushSettings({ replies: true }), /Unknown notification group/);
});

test('safety, moderation, billing and shop notices cannot be switched off', () => {
  const allOff = { comments: false, likes: false, follows: false, enquiries: false, shares: false, updates: false };
  for (const kind of ['moderation', 'report_outcome', 'offering_review', 'billing', 'shop', 'anything_new']) {
    assert.equal(groupOf(kind), 'always');
    assert.ok(!hiddenKinds(allOff).includes(kind));
    assert.equal(plan([item(kind, at(12))], allOff, at(12, 1), 0).send.length, 1);
  }
  assert.deepEqual(hiddenKinds({ ...DEFAULT_PUSH_SETTINGS, enquiries: false, likes: false }).sort(), ['enquiry', 'enquiry_reply', 'like']);
  for (const kind of ['comment', 'reply', 'like', 'follow', 'enquiry', 'enquiry_reply']) assert.equal(plan([item(kind, at(12))], allOff, at(19, 1), 0).skip.length, 1);
});

test('the worker sends one message per batch, drops dead devices and never pushes a backlog', async () => {
  const service = new PushService(database as any);
  const previous = process.env.MATLAO_SETTINGS_ENCRYPTION_KEY;
  process.env.MATLAO_SETTINGS_ENCRYPTION_KEY = env.MATLAO_SETTINGS_ENCRYPTION_KEY;
  const { publicKey } = await service.publicKey();
  process.env.MATLAO_SETTINGS_ENCRYPTION_KEY = previous;
  assert.equal(Buffer.from(publicKey, 'base64url').length, 65);
  assert.equal((await pushIdentity(sql, env))?.publicKey, publicKey);
  const phone = browser();
  const laptop = browser();
  await assert.rejects(service.subscribe({ accountId: member, identityId: null } as any, { endpoint: 'https://evil.example/x', keys: phone.keys }), /not supported/);
  await service.subscribe({ accountId: member, identityId: null } as any, { endpoint: 'https://fcm.googleapis.com/fcm/send/phone', keys: phone.keys });
  await service.subscribe({ accountId: member, identityId: null } as any, { endpoint: 'https://web.push.apple.com/laptop', keys: laptop.keys });
  const { createHash } = await import('node:crypto');
  assert.ok((await service.settings({ accountId: member })).deviceKeys.includes(createHash('sha256').update('https://web.push.apple.com/laptop').digest('hex')));
  // Someone without a device: their notification is marked skipped and never sent later.
  await sql.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,'q1','comment','t','b')", [randomUUID(), quietMember]);
  await sql.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body,created_at) VALUES($1,$2,'m1','comment','Ama commented on your post','Lovely',$3),($4,$2,'m2','reply','Kofi replied to you','Thanks',$3),($5,$2,'m3','follow','New follower','Esi followed you.',$3)",
    [randomUUID(), member, at(12), randomUUID(), randomUUID()]);
  const sent: { endpoint: string; message: any }[] = [];
  const send = async (_identity: unknown, target: any, message: unknown) => { sent.push({ endpoint: target.endpoint, message }); return target.endpoint.includes('apple') ? 'gone' as const : 'sent' as const; };
  await deliverPushes(sql, { now: at(12, 5), env, send });
  assert.equal(sent.length, 2, 'one message to each device');
  assert.equal(sent[0]!.message.title, '2 new updates on Matlao');
  assert.equal(sent[0]!.message.unread, 3);
  const devices = (await sql.query('SELECT endpoint FROM push_subscriptions WHERE account_id=$1', [member])).rows;
  assert.deepEqual(devices.map((row: any) => row.endpoint), ['https://fcm.googleapis.com/fcm/send/phone'], 'a device the push service no longer knows is removed');
  const states = (await sql.query('SELECT event_key,push_state FROM notifications ORDER BY event_key')).rows.map((row: any) => row.event_key + ':' + row.push_state);
  assert.deepEqual(states, ['m1:sent', 'm2:sent', 'm3:null', 'q1:skipped']);
  await deliverPushes(sql, { now: at(19, 2), env, send });
  assert.equal(sent.at(-1)!.message.title, 'A new follower');
  assert.equal(sent.length, 3);
  await deliverPushes(sql, { now: at(19, 3), env, send });
  assert.equal(sent.length, 3, 'nothing is sent twice');
});

test('a member in Nairobi gets nothing at 22:30 there, while one in Accra is still awake (M-236)', async () => {
  const people = { nairobi: randomUUID(), accra: randomUUID() };
  const { keys } = browser();
  for (const [name, id] of Object.entries(people)) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan,country) VALUES($1,'personal',$2,'Free',$3)", [id, name, name === 'nairobi' ? 'KE' : 'GH']);
    await sql.query("INSERT INTO push_subscriptions(id,account_id,endpoint,p256dh,auth) VALUES($1,$2,$3,$4,$5)", [randomUUID(), id, 'https://fcm.googleapis.com/fcm/send/' + name, keys.p256dh, keys.auth]);
    await sql.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body,created_at) VALUES($1,$2,$3,'comment','t','b',$4)", [randomUUID(), id, 'zone:' + name, at(19, 29)]);
  }
  const sent: string[] = [];
  const send = async (_identity: unknown, target: any) => { sent.push(target.endpoint.split('/').at(-1)); return 'sent' as const; };
  // An organisation without a country, reached on the phone of the person in Nairobi.
  const salon = randomUUID(); const person = randomUUID();
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,accesslobby_organization_id) VALUES($1,'organization','Salon','Free',$2)", [salon, randomUUID()]);
  await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://push.example.test',$2,$3,'nairobi')", [person, person, people.nairobi]);
  await sql.query("INSERT INTO push_subscriptions(id,account_id,identity_id,endpoint,p256dh,auth) VALUES($1,$2,$3,'https://fcm.googleapis.com/fcm/send/salon',$4,$5)", [randomUUID(), salon, person, keys.p256dh, keys.auth]);
  await sql.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body,created_at) VALUES($1,$2,'zone:salon','comment','t','b',$3)", [randomUUID(), salon, at(19, 29)]);
  await deliverPushes(sql, { now: at(19, 30), env, send });
  assert.deepEqual(sent, ['accra']);
  // 07:00 the next morning in Nairobi is 04:00 in Accra.
  await deliverPushes(sql, { now: new Date(at(28).getTime()), env, send });
  assert.deepEqual(sent.sort(), ['accra', 'nairobi', 'salon']);
});

test('admins can change quiet hours, the summary time, the daily limit and switch device notices off (M-086)', () => {
  const settings = DEFAULT_PUSH_SETTINGS;
  const rules = { ...DEFAULT_PUSH_RULES, quietStart: 1, quietEnd: 6, digestHour: 12, dailyLimit: 2, maxAgeHours: 2 };
  assert.equal(isQuiet(at(23), rules), false);
  assert.equal(isQuiet(at(3), rules), true);
  assert.equal(isQuiet(at(3), { ...rules, quietStart: 4, quietEnd: 4 }), false, 'equal hours mean no quiet time');
  assert.equal(plan([item('follow', at(11))], settings, at(12, 1), 0, rules).digest.length, 1);
  assert.deepEqual(plan([item('comment', at(12))], settings, at(12, 1), 2, rules).send.length, 0);
  assert.equal(plan([item('comment', at(9))], settings, at(12), 0, rules).skip.length, 1, 'older than 2 hours');
  assert.equal(plan([item('billing', at(12))], settings, at(12, 1), 0, { ...rules, on: false }).skip.length, 1);
  assert.equal(groupOf('share'), 'shares');
  assert.throws(() => parsePushRules({ ...DEFAULT_PUSH_RULES, dailyLimit: 0 }), /Daily limit/);
  assert.throws(() => parsePushRules({ ...DEFAULT_PUSH_RULES, quietStart: 24 }), /Quiet hours start/);
  assert.throws(() => parsePushRules({ ...DEFAULT_PUSH_RULES, extra: 1 }), /Unknown notification rule/);
  assert.deepEqual(readPushRules({ dailyLimit: 'lots' }), DEFAULT_PUSH_RULES);
  assert.deepEqual(readPushRules({ dailyLimit: 8 }), { ...DEFAULT_PUSH_RULES, dailyLimit: 8 });
});


test('only staff read the rules, only admins change them, and off means nothing is sent (M-086)', async () => {
  const service = new PushService(database as any);
  const admin = { accountId: member, identityId: randomUUID() };
  const moderator = { accountId: quietMember, identityId: randomUUID() };
  for (const [person, role] of [[admin, 'admin'], [moderator, 'moderator']] as const) {
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://push.example.test', person.identityId, person.accountId, role]);
    await sql.query('INSERT INTO staff_roles(identity_id,role) VALUES($1,$2)', [person.identityId, role]);
  }
  await assert.rejects(service.rules({ accountId: member, identityId: randomUUID() }), /review role/);
  assert.deepEqual((await service.rules(moderator)).rules, DEFAULT_PUSH_RULES);
  await assert.rejects(service.updateRules(moderator, DEFAULT_PUSH_RULES), /admin role/);
  await assert.rejects(service.updateRules(admin, { ...DEFAULT_PUSH_RULES, dailyLimit: 99 }), /Daily limit/);
  assert.equal((await service.updateRules(admin, { ...DEFAULT_PUSH_RULES, on: false })).rules.on, false);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE action='admin.notification_rules'")).rows[0].n, 1);
  await sql.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body,created_at) VALUES($1,$2,'off1','comment','t','b',$3)", [randomUUID(), member, at(12)]);
  const sent: unknown[] = [];
  await deliverPushes(sql, { now: at(12, 5), env, send: async () => { sent.push(1); return 'sent' as const; } });
  assert.equal(sent.length, 0);
  assert.equal((await sql.query("SELECT push_state FROM notifications WHERE event_key='off1'")).rows[0].push_state, 'skipped');
  await service.updateRules(admin, DEFAULT_PUSH_RULES);
});

test('every notice leads to the page it is about (M-146)', () => {
  const id = '95622b24-e369-4bc1-9f72-d0141039c0bc';
  const href = (kind: string, eventKey: string, postId: string | null = null) => linkFor({ kind, eventKey, postId })?.href ?? null;
  assert.equal(href('shop', 'shop:save:stock:med-main-prod_01ABC:2026-12-22'), '/shop/product/?id=med-main-prod_01ABC');
  assert.equal(href('shop', `shop:dispatched:${id}`), `/shop/orders/?order=${id}`);
  assert.equal(href('shop', `shop:refunded:${id}:4000`), `/shop/orders/?order=${id}`);
  assert.equal(href('shop', `shop:request:answered:${id}:1`), '/shop/request/');
  assert.equal(href('shop', 'shop-store:fee:main:period:2026-12-01'), '/wallet/');
  assert.equal(href('booking', `booking:new:${id}`), '/bookings/?tab=seller');
  assert.equal(href('booking', `booking:refund_owed:${id}`), '/bookings/?tab=setup');
  for (const step of ['reminder-first', 'reminder-last']) assert.equal(href('booking', `booking:${step}:${id}`), '/bookings/');
  for (const step of ['disputed', 'decided-seller', 'move-seller', 'reminder-seller-first', 'reminder-seller-last']) assert.equal(href('booking', `booking:${step}:${id}`), '/bookings/?tab=seller');
  assert.equal(href('content_moderated', `offering:${id}:moderation:2`), '/offerings/');
  assert.equal(href('booking', `booking:refunded:${id}`), '/bookings/');
  for (const step of ['review', 'lasted']) assert.equal(href('booking', `booking:${step}:${id}`), `/bookings/review/?id=${id}`);
  assert.equal(href('billing', `wallet:topup:${id}`), '/wallet/');
  assert.equal(href('billing', `intel:paid:${id}`), `/intelligence/invoice/?id=${id}`);
  assert.equal(href('billing', `billing:lapsed:${id}:2026-12-22`), '/plans/');
  assert.equal(href('promotion', `ads:approved:${id}`), '/promote/sponsor/');
  assert.equal(href('promotion', `promotion:paid:${id}`), '/promote/results/');
  assert.equal(href('follow', `follow:${id}:${id}`), `/profile/?id=${id}`);
  assert.equal(href('follow', `follow-limited:${id}:2026-12-22`), '/people/');
  assert.equal(href('share', `share:collection:${id}:${id}`), `/collection/?id=${id}`);
  assert.equal(href('comment', 'x', id), `/post/?id=${id}`);
  const message = '0f0c3ac5-3c57-4a0e-8f0d-6a4a3a1f2b11';
  assert.equal(href('enquiry', `enquiry:${id}`, id), `/activity/?thread=${id}`, 'the conversation, not the post it began on');
  assert.equal(href('enquiry_reply', `enquiry-message:${message}:${id}`), `/activity/?thread=${id}`);
  assert.equal(href('enquiry_reply', `enquiry-message:${message}`), '/activity/?tab=enquiries', 'an older notice does not name its enquiry');
  assert.equal(href('contact', 'contact:MT-ABC:1'), '/help/contact/#mine');
  for (const kind of ['content_hidden', 'content_returned', 'content_removed', 'post_removed', 'content_review']) assert.equal(href(kind, `post:${id}:moderation:2`, id), '/activity/?tab=reports#decisions');
  assert.equal(href('content_restored', `post:${id}:moderation:3`, id), `/post/?id=${id}`);
  assert.equal(href('report_reviewed', `report:${id}:resolved`), null);
});
