import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ContentService } from '../dist/content/content.service.js';
import { BookingService } from '../dist/bookings/booking.service.js';
import { AccountDataService, purgeDueAccounts } from '../dist/content/account-data.js';
import { lookName, parseWhatsapp } from '../dist/content/asks.js';

// M-173: "Ask for this look", with WhatsApp as a choice, and home visits on a service.
const pg = new PGlite();
const client = (connection: any) => ({ query: async (statement: string, params: unknown[] = []) => {
  const result = await connection.query(statement, params);
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
} });
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const content = new ContentService(database as any);
const actor = (displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Pro', displayName });
const maker = actor('Esi Maker'), asker = actor('Ama Asker'), curated = actor('Matlao picks'), leaving = actor('Leaving Maker');
const osu = randomUUID();
let look: string; let withService: string; let service: string; let picked: string;

async function asset(owner: typeof maker, kind: string) {
  const id = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,$3,'ready',$4,$5,$6,$7,$8,500,$9,now()+interval '1 hour')`,
  [id, owner.accountId, kind, `f-${id}`, `o/${id}`, `u/${id}`, `r/${id}`, kind === 'audio' ? 'audio/mp4' : 'image/webp', kind === 'audio' ? 61 : null]);
  return id;
}
async function post(owner: typeof maker, caption: string) {
  const collection = (await content.createCollection(owner, { name: `Looks ${randomUUID()}` })).collection;
  const made = await content.createPost(owner, { clientRequestId: randomUUID(), collectionId: collection.id, domainId: 'hair', placeId: osu,
    mediaIds: [await asset(owner, 'image')], narrationId: await asset(owner, 'audio'), narrationVisibility: 'public', caption, privateContext: '', rightsConfirmed: true });
  await sql.query("UPDATE posts SET status='published',published_at=now() WHERE id=$1", [made.post.id]);
  return made.post.id as string;
}
const ask = (extra: Record<string, unknown>, who = asker) => content.createEnquiry(who, { clientRequestId: randomUUID(), message: 'How much, and when are you free?', ...extra }) as Promise<any>;
const limits = (value: unknown) => sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(value)]);

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  // Repeatable: running it again changes nothing.
  await pg.exec(await readFile(new URL('0133_home_visits_and_asks.sql', dir), 'utf8'));
  await limits(unlimitedWrites());
  for (const one of [maker, asker, curated, leaving]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Pro')", [one.accountId, one.displayName]);
    await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://asks.example.test',$4,$2,$3)", [one.identityId, one.accountId, one.displayName, one.identityId]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [one.identityId, one.accountId]);
  }
  await sql.query("INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source) VALUES($1,'Asktown','Accra','GH','neighbourhood',true,'approved','test-fixture')", [osu]);
  look = await post(maker, 'Fulani braids with beads\nThree hours, soft on the edges.');
  withService = await post(maker, 'Knotless, mid-back');
  picked = await post(curated, 'Editor pick');
  await sql.query('UPDATE accounts SET managed=true WHERE id=$1', [curated.accountId]);
  service = ((await content.createOffering(maker, { clientRequestId: randomUUID(), kind: 'service', name: 'Knotless braids', description: 'Mid-back, hair included.', placeId: osu, imageIds: [await asset(maker, 'image')], priceMinor: 45000, homeVisits: true })) as any).offering.id;
  await sql.query("INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind,status) VALUES($1,$2,$3,$4,'own','active')", [randomUUID(), withService, service, maker.accountId]);
});
after(async () => { await pg.close(); });

test('a WhatsApp number is read the way people write it', () => {
  for (const typed of ['024 123 4567', '0241234567', '+233 24 123 4567', '00233241234567', '233-24-123-4567']) assert.equal(parseWhatsapp(typed), '233241234567', typed);
  assert.equal(parseWhatsapp('+44 7700 900123'), '447700900123');
  assert.equal(parseWhatsapp(''), null);
  for (const wrong of ['12345', '024 123', 'call me', '02412345678', '+0241234567', 5]) assert.throws(() => parseWhatsapp(wrong), /WhatsApp number/, String(wrong));
  assert.equal(lookName(null, 'Fulani braids\nmore'), 'Fulani braids');
  assert.equal(lookName('', 'x'.repeat(200)).length, 100);
});

test('anyone signed in can ask about a look that has no listing, and the maker is told once', async () => {
  const body = { clientRequestId: randomUUID(), message: 'I love this. How much?', postId: look };
  const { enquiry } = await ask(body);
  assert.deepEqual([enquiry.recipient.id, enquiry.postId, enquiry.offering.kind, enquiry.offering.name], [maker.accountId, look, 'look', 'Fulani braids with beads']);
  assert.equal((await ask(body)).enquiry.id, enquiry.id, 'the same request is one message');
  const notices = (await sql.query('SELECT title,post_id FROM notifications WHERE account_id=$1 AND event_key=$2', [maker.accountId, `enquiry:${enquiry.id}`])).rows;
  assert.equal(notices.length, 1);
  const reply = await content.replyToEnquiry(maker, enquiry.id, { clientRequestId: randomUUID(), message: 'GHS 200. Saturday?' }) as any;
  assert.equal(reply.enquiry.messages.length, 2);
  assert.ok((await content.listEnquiries(maker, {}) as any).items.some((item: any) => item.id === enquiry.id));
});

test('a post with its own service asks about that service', async () => {
  const { enquiry } = await ask({ postId: withService });
  assert.deepEqual([enquiry.offering.id, enquiry.offering.kind], [service, 'service']);
});

test('a profile can be asked; nobody can ask themselves, a managed, closed, hidden or blocking account', async () => {
  const { enquiry } = await ask({ accountId: maker.accountId });
  assert.deepEqual([enquiry.postId, enquiry.offering.kind], [null, 'person']);
  await assert.rejects(ask({ accountId: maker.accountId }, maker), /your own account/);
  await assert.rejects(ask({ postId: look }, maker), /your own account/);
  await assert.rejects(ask({ postId: picked }), /managed/);
  await assert.rejects(ask({}), /Account/);
  await assert.rejects(ask({ postId: randomUUID() }), /not found/);
  await content.setAskSettings(maker, { open: false, whatsapp: '0241234567' });
  await assert.rejects(ask({ postId: look }), /not taking messages/);
  await assert.rejects(content.askOnWhatsapp(asker, { postId: look }), /not taking messages/);
  await assert.rejects(content.askOnWhatsapp(asker, { postId: withService }), /WhatsApp/);
  assert.equal((await ask({ postId: withService })).enquiry.offering.id, service, 'a listed service can still be asked about');
  assert.equal(((await content.getPost(look, asker.accountId)) as any).post.author.takesAsks, undefined);
  await content.setAskSettings(maker, { open: true, whatsapp: null });
  for (const [on, off] of [["UPDATE accounts SET profile_status='hidden' WHERE id=$1", "UPDATE accounts SET profile_status='visible' WHERE id=$1"], ['UPDATE accounts SET deactivated_at=now() WHERE id=$1', 'UPDATE accounts SET deactivated_at=NULL WHERE id=$1']]) {
    await sql.query(on!, [maker.accountId]);
    try { await assert.rejects(ask({ accountId: maker.accountId }), /not found/); } finally { await sql.query(off!, [maker.accountId]); }
  }
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [maker.accountId, asker.accountId]);
  await assert.rejects(ask({ accountId: maker.accountId }));
  await sql.query('DELETE FROM account_blocks');
  await sql.query("UPDATE posts SET visibility='private' WHERE id=$1", [look]);
  await assert.rejects(ask({ postId: look }), /not found/);
  await sql.query("UPDATE posts SET visibility='public' WHERE id=$1", [look]);
});

test('the WhatsApp number is never in a public answer; one signed-in person at a time gets the link, within the limit', async () => {
  await assert.rejects(content.askOnWhatsapp(asker, { postId: look }), /does not take WhatsApp/);
  await content.setAskSettings(maker, { open: true, whatsapp: '024 123 4567' });
  assert.deepEqual(await content.askSettings(maker.accountId), { open: true, whatsapp: '233241234567' });
  const seen = [await content.getPost(look, asker.accountId), await content.publicProfile(maker.accountId, asker.accountId), await content.searchPublic({ q: 'fulani braids' }, asker.accountId), await content.getOffering(service, asker.accountId), await ask({ postId: look })] as any[];
  assert.deepEqual([seen[0].post.author.takesAsks, seen[0].post.author.whatsapp, seen[1].account.takesAsks, seen[1].account.whatsapp], [true, true, true, true]);
  assert.ok(!/241234567/.test(JSON.stringify(seen)));
  assert.deepEqual(await content.askOnWhatsapp(asker, { postId: look }), { url: 'https://wa.me/233241234567' });
  assert.deepEqual(await content.askOnWhatsapp(asker, { accountId: maker.accountId }), { url: 'https://wa.me/233241234567' });
  await assert.rejects(content.askOnWhatsapp(curated, { postId: look }), /cannot send/);
});

test('home visits: only a service has them, an older page does not clear them, and a home booking fee sets them', async () => {
  const read = async () => ((await content.getOffering(service, asker.accountId)) as any).offering;
  assert.equal((await read()).homeVisits, true);
  const terms = { name: 'Knotless braids', description: 'Mid-back, hair included.', imageIds: [await asset(maker, 'image')], priceMinor: 45000 };
  const change = async (extra: Record<string, unknown>) => content.updateOffering(maker, service, { ...terms, version: (await read()).version, ...extra });
  await change({});
  assert.equal((await read()).homeVisits, true);
  await change({ homeVisits: false });
  assert.equal((await read()).homeVisits, undefined);
  await new BookingService(database as any, null).setFees(maker, service, { homePercent: '20' });
  assert.equal((await read()).homeVisits, true);
  await assert.rejects(content.createOffering(maker, { clientRequestId: randomUUID(), kind: 'product', name: 'Comb', description: 'A comb.', placeId: osu, imageIds: [], homeVisits: true }), /home visits/);
});

test('taking a number counts as an enquiry against the daily limit', async () => {
  const strict = structuredClone(unlimitedWrites()) as any;
  for (const level of Object.values(strict.levels ?? strict) as any[]) if (level?.enquiry) Object.assign(level.enquiry, { day: 1 });
  await limits(strict);
  try {
    await sql.query('DELETE FROM write_counts').catch(() => undefined);
    await content.askOnWhatsapp(asker, { postId: look });
    await assert.rejects(content.askOnWhatsapp(asker, { postId: look }), /limit|today|tomorrow|too many/i);
  } finally { await limits(unlimitedWrites()); }
});

test('the download holds the setting and the number; deleting the account erases them', async () => {
  await content.setAskSettings(leaving, { open: true, whatsapp: '+233 20 765 4321' });
  const data = new AccountDataService(database as any);
  const exported = await data.exportData(leaving) as any;
  assert.deepEqual([exported.account.asksOpen, exported.account.whatsappNumber], [true, '233207654321']);
  await sql.query("INSERT INTO account_deletions(id,account_id,requested_at,due_at) VALUES($1,$2,now()-interval '31 days',now()-interval '1 day')", [randomUUID(), leaving.accountId]);
  await purgeDueAccounts(database as any);
  assert.deepEqual((await sql.query('SELECT asks_open,whatsapp_number FROM accounts WHERE id=$1', [leaving.accountId])).rows[0], { asks_open: false, whatsapp_number: null });
});
