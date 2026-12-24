import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { IntelReportsService, parseFindings, reportPeriod } from '../dist/intelligence/reports.service.js';
import { countFigures } from '../dist/intelligence/report-figures.js';

// M-156: Data & Intelligence reports from real, grouped activity only.
const pg = new PGlite();
const client = (connection: any) => ({ query: async (statement: string, params: unknown[] = []) => {
  const result = await connection.query(statement, params);
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
} });
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const now = Date.parse('2027-02-10T09:00:00Z');
const service = new IntelReportsService(database, { env: { APP_ORIGIN: 'https://staging.matlao.com' }, now: () => now });
const person = () => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: 'P' });
type Person = ReturnType<typeof person>;
const members = Array.from({ length: 70 }, person);
const [admin, reader, visitor] = [person(), person(), person()];
const place = randomUUID();
const note = { heading: 'Hair imports', text: 'Imports grew.', source: 'Example statistics', url: 'https://example.test/hair', date: '2026-12-01' };

async function addAccount(who: Person, extra = '') {
  await sql.query(`INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','P','Free')`, [who.accountId]);
  if (extra) await sql.query(`UPDATE accounts SET ${extra} WHERE id=$1`, [who.accountId]);
  await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://r.example.test',$2,$3,'P')", [who.identityId, who.identityId, who.accountId]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [who.identityId, who.accountId]);
}
const search = (words: string, who: { account?: string; visitor?: string }, at = '2027-01-12T10:00:00Z') => sql.query(
  "INSERT INTO analytics_events(id,name,source,account_id,visitor_hash,surface,props,created_at) VALUES(gen_random_uuid(),'search_performed','server',$1,$2,'search',$3::jsonb,$4)",
  [who.account ?? null, who.visitor ? createHash('md5').update(who.visitor).digest('hex') : null, JSON.stringify({ words, area: '', domain: 'hair', results: 1, filtered: false }), at]);

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await pg.exec(await readFile(new URL('0124_intelligence_reports.sql', dir), 'utf8'));
  for (const who of [admin, reader, visitor, ...members]) await addAccount(who);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
  await sql.query("INSERT INTO intel_subscriptions(account_id,plan,paid_through) VALUES($1,'reports',$2)", [reader.accountId, '2027-03-01T00:00:00Z']);
  await sql.query("INSERT INTO places(id,name,parent_name,country_code,is_fine,status) VALUES($1,'Osu','Accra','GH',true,'approved')", [place]);
});

test('only groups of 50 or more are reported, rounded down, and never staff, curated or sample accounts', async () => {
  for (const who of members.slice(0, 57)) { await search('knotless braids', { account: who.accountId }, '2027-01-01T08:00:00Z'); await search('knotless braids', { account: who.accountId }); }
  for (const who of members.slice(0, 49)) await search('silk press', { account: who.accountId });
  // 49 members and one person who may not be counted: still too small.
  await search('silk press', { account: admin.accountId });
  const curated = person(); await addAccount(curated, "managed=true");
  await search('silk press', { account: curated.accountId });
  // Signed out, one person can look like many, so it never counts.
  for (let i = 0; i < 60; i++) await search('locs', { visitor: `v${i}` });
  // A person acting for an organisation is not a second person.
  for (const who of members.slice(0, 49)) {
    const shop = randomUUID();
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan,accesslobby_organization_id) VALUES($1,'organization','S','Free',$2)", [shop, randomUUID()]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [who.identityId, shop]);
    await search('silk press', { account: shop });
  }
  for (const who of members.slice(0, 63)) await search('ponytail', { account: who.accountId });
  // Another month does not count.
  for (const who of members) await search('wigs', { account: who.accountId }, '2027-02-01T00:00:00Z');
  const figures = await countFigures(sql as any, '2027-01-01', '2027-02-01');
  const searches = figures.find((item) => item.key === 'searches')!;
  assert.deepEqual(searches.rows, [{ name: 'ponytail', people: 60 }, { name: 'knotless braids', people: 50 }]);
  assert.equal(searches.tooSmall, 1);
  // December began before the first search was kept, so it has no search figures, and says why.
  const earlier = (await countFigures(sql as any, '2026-12-01', '2027-01-01'))[0];
  assert.deepEqual([earlier.rows, earlier.note], [[], 'Matlao did not keep searches for the whole period.']);
});

test('styles and prices count each person once', async () => {
  for (const [i, who] of members.entries()) {
    const [post, collection] = [randomUUID(), randomUUID()];
    await sql.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'c')", [collection, who.accountId]);
    await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,caption,collection_id,place_id,status,visibility,style_category,published_at)
      VALUES($1,$2,$3,'f','c',$5,$4,'published','public','Braids','2027-01-05T00:00:00Z')`, [post, who.accountId, post, place, collection]);
    for (const price of [1000, 10000 + i * 100, 900000]) await sql.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,price_minor,price_currency,created_at)
      VALUES($1,$2,$3,'f','service','s','d',$4,$5,'GHS','2027-01-06T00:00:00Z')`, [randomUUID(), who.accountId, randomUUID(), place, price]);
  }
  const figures = await countFigures(sql as any, '2027-01-01', '2027-02-01');
  assert.deepEqual(figures.find((item) => item.key === 'posted')!.rows, [{ name: 'Braids', people: 70 }]);
  assert.deepEqual(figures.find((item) => item.key === 'prices')!.rows, [{ id: place, name: 'Osu, Accra', people: 70, low: 117, high: 152 }]);
});

test('prices count shown services only, one person once, and keep places with one name apart', async () => {
  const other = randomUUID();
  await sql.query("INSERT INTO places(id,name,parent_name,region_name,country_code,is_fine,status) VALUES($1,'Osu','Accra','Volta','GH',true,'approved')", [other]);
  await sql.query("UPDATE places SET region_name='Greater Accra' WHERE id=$1", [place]);
  const offer = (account: string, at: string, price: number) => sql.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,price_minor,price_currency,created_at)
    VALUES($1,$2,$3,'f','service','s','d',$4,$5,'GHS','2027-01-02T00:00:00Z')`, [randomUUID(), account, randomUUID(), at, price]);
  for (const who of members.slice(0, 50)) await offer(who.accountId, other, 5000);
  const prices = async () => (await countFigures(sql as any, '2027-01-01', '2027-02-01')).find((item) => item.key === 'prices')!;
  assert.deepEqual((await prices()).rows.map((row) => [row.name, row.people]), [['Osu, Accra, Greater Accra', 70], ['Osu, Accra, Volta', 50]]);
  // The same person's organisation does not make a fifty-first seller, and a closed account's prices are gone.
  const shops = (await sql.query("SELECT m.account_id FROM account_memberships m JOIN accounts a ON a.id=m.account_id WHERE a.kind='organization' AND m.identity_id=$1", [members[0].identityId])).rows;
  await offer((shops[0] as any).account_id, other, 5000);
  assert.equal((await prices()).rows[1].people, 50);
  await sql.query('UPDATE accounts SET deactivated_at=now() WHERE id=$1', [members[1].accountId]);
  assert.deepEqual((await prices()).rows.map((row) => row.name), ['Osu, Accra']);
  await sql.query('UPDATE accounts SET deactivated_at=NULL WHERE id=$1', [members[1].accountId]);
});

test('a report covers a finished period once, and research needs a source, an address and a date', async () => {
  for (const [kind, start, why] of [['month', '2027-02', /not over/], ['quarter', '2026-11', /quarter starts/], ['month', '2026-13', /Choose the month/], ['year', '2026-01', /month or a quarter/]] as const) assert.throws(() => reportPeriod(kind, start, now), why);
  assert.deepEqual(reportPeriod('quarter', '2026-10', now), { kind: 'quarter', starts: '2026-10-01', ends: '2027-01-01', label: 'October to December 2026' });
  for (const [change, why] of [[{ source: '' }, /source is missing/], [{ url: 'http://example.test' }, /https/], [{ url: 'javascript:alert(1)' }, /https/], [{ url: `https://example.test/${'é'.repeat(100)}` }, /too long/], [{ date: '2027-02-30' }, /date of the source/], [{ date: '2028-01-01' }, /date of the source/], [{ text: '<b>x</b>' }, /plain text/]] as const) assert.throws(() => parseFindings([{ ...note, ...change }], now), why);
  await assert.rejects(service.start(reader, { kind: 'month', start: '2027-01' }), /admin role/);
  await assert.rejects(service.adminList(reader), /admin role/);
});

test('a report is drafted, checked, published to plan holders only, and can be taken back', async () => {
  const draft: any = await service.start(admin, { kind: 'month', start: '2027-01' });
  await assert.rejects(service.start(admin, { kind: 'month', start: '2027-01' }), /already a report/);
  assert.deepEqual((await service.list()).reports, []);
  await assert.rejects(service.read(reader, draft.id), /not found/);
  await assert.rejects(service.publish(admin, draft.id, { version: 1 }), /summary first/);
  // Figures sent by the page are ignored: only the server counts.
  const saved: any = await service.save(admin, draft.id, { version: 1, title: 'January', summary: 'Braids lead.', findings: [note], leftOut: ['searches:ponytail', 'searches:made up'], figures: [{ key: 'searches', rows: [{ name: 'x', people: 9999 }] }] });
  assert.deepEqual([saved.version, saved.leftOut], [2, ['searches:ponytail']]);
  await assert.rejects(service.save(admin, draft.id, { version: 1, title: 'Old', summary: '', findings: [], leftOut: [] }), /Someone else changed/);
  await assert.rejects(service.publish(admin, draft.id, { version: 1 }), /Someone else changed/);
  await service.publish(admin, draft.id, { version: 2 });
  assert.deepEqual((await service.list()).reports.map((row: any) => [row.title, row.period]), [['January', 'January 2027']]);
  const view: any = await service.read(reader, draft.id);
  assert.deepEqual(view.figures.find((item: any) => item.key === 'searches').rows, [{ name: 'knotless braids', people: 50 }]);
  assert.deepEqual([view.findings, view.staging, view.leftOut], [[note], true, undefined]);
  await assert.rejects(service.read(visitor, draft.id), /needs a Data & Intelligence plan/);
  assert.equal((await sql.query("SELECT 1 FROM notifications WHERE event_key LIKE 'intel:report:%'")).rows.length, 1);
  await assert.rejects(service.save(admin, draft.id, { version: 3, title: 'New', summary: 'x', findings: [], leftOut: [] }), /published/);
  await assert.rejects(service.remove(admin, draft.id), /back to draft/);
  await service.withdraw(admin, draft.id);
  await assert.rejects(service.read(reader, draft.id), /not found/);
  await assert.rejects(service.remove(admin, draft.id), /can’t be deleted/);
  await service.publish(admin, draft.id, { version: 4 });
  assert.equal((await sql.query("SELECT 1 FROM notifications WHERE event_key LIKE 'intel:report:%'")).rows.length, 1);
  await sql.query("UPDATE intel_subscriptions SET paid_through=$1", [new Date(now - 1000).toISOString()]);
  await assert.rejects(service.read(reader, draft.id), /needs a Data & Intelligence plan/);
});

test('a place left out stays left out when its name is written differently later', async () => {
  const draft: any = (await service.adminList(admin) as any).reports.find((row: any) => row.period === 'January 2027') ?? await service.start(admin, { kind: 'quarter', start: '2026-10' });
  const prices = draft.figures.find((item: any) => item.key === 'prices').rows;
  assert.deepEqual(prices.map((row: any) => row.name), ['Osu, Accra, Greater Accra', 'Osu, Accra, Volta']);
  const second = prices[1].id;
  if (draft.status === 'published') await service.withdraw(admin, draft.id);
  const version = async () => (await service.adminList(admin) as any).reports.find((row: any) => row.id === draft.id).version;
  const words = { title: 'January', summary: 'Braids lead.', findings: [note] };
  await service.save(admin, draft.id, { ...words, version: await version(), leftOut: [`prices:${second}`] });
  await sql.query("UPDATE places SET region_name='Oti' WHERE id=$1", [second]);
  const again: any = await service.save(admin, draft.id, { ...words, version: await version(), leftOut: [`prices:${second}`], recount: true });
  assert.equal(again.figures.find((item: any) => item.key === 'prices').rows[1].name, 'Osu, Accra, Oti');
  // Left out in the same step as a count that finds too few people: still left out if it comes back.
  await sql.query("UPDATE content_offerings SET status='archived' WHERE place_id=$1", [second]);
  await service.save(admin, draft.id, { ...words, version: await version(), leftOut: [] });
  const gone: any = await service.save(admin, draft.id, { ...words, version: await version(), leftOut: [`prices:${second}`], recount: true });
  assert.deepEqual([gone.figures.find((item: any) => item.key === 'prices').rows.length, gone.leftOut], [1, [`prices:${second}`]]);
  await sql.query("UPDATE content_offerings SET status='active' WHERE place_id=$1", [second]);
  await service.save(admin, draft.id, { ...words, version: await version(), leftOut: [`prices:${second}`], recount: true });
  assert.deepEqual((await service.read(admin, draft.id)).figures.find((item: any) => item.key === 'prices')!.rows.map((row: any) => row.name), ['Osu, Accra, Greater Accra']);
});

test('an empty period cannot be published until there is research with a source', async () => {
  const draft: any = await service.start(admin, { kind: 'month', start: '2026-11' });
  assert.ok(draft.figures.every((item: any) => item.key === 'prices' || item.rows.length === 0));
  const words = { title: 'November', summary: 'Nothing yet.', leftOut: [] };
  await service.save(admin, draft.id, { ...words, version: 1, findings: [] });
  await assert.rejects(service.publish(admin, draft.id, { version: 2 }), /nothing to publish yet: no Matlao figure covers 50 people/);
  await service.save(admin, draft.id, { ...words, version: 2, findings: [note], recount: true });
  await service.publish(admin, draft.id, { version: 3 });
  const other: any = await service.start(admin, { kind: 'month', start: '2026-10' });
  assert.deepEqual(await service.remove(admin, other.id), { deleted: true });
});
