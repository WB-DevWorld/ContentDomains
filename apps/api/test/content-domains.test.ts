import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContentDomainsService, assertOpenDomain, domainIdFromName, openDomains, parseStyleCategories } from '../dist/content/content-domains.js';
import { parsePostInput } from '../dist/content/content.policy.js';

const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const domains = new ContentDomainsService(database as any);

async function person(name: string, role?: string) {
  const who = { identityId: randomUUID(), accountId: randomUUID() };
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Pro')", [who.accountId, name]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [who.identityId, 'https://domains.example.test', who.identityId, who.accountId, name]);
  if (role) await sql.query('INSERT INTO staff_roles(identity_id,role) VALUES($1,$2)', [who.identityId, role]);
  return who;
}

before(async () => {
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) await pg.exec(await readFile(new URL(file, migrations), 'utf8'));
});
after(async () => { await pg.close(); });

test('Studio is offered only switched-on, ready domains with their categories; today that is Hair (M-110)', async () => {
  assert.deepEqual(await openDomains(sql), [{ id: 'hair', name: 'Hair', styleCategories: ['Braids', 'Natural', 'Cuts', 'Locs', 'Silk press', 'Colour', 'Wigs', 'Hair care'] }]);
  await assertOpenDomain(sql, 'hair');
  await assertOpenDomain(sql, 'hair', 'Locs');
  await assert.rejects(assertOpenDomain(sql, 'hair', 'Acrylics'), /from the list/);
  await assert.rejects(assertOpenDomain(sql, 'nails'), /not open for posts/);
  // The policy accepts any domain-shaped id; the service decides whether it is open.
  const base = { clientRequestId: 'x', collectionId: randomUUID(), placeId: randomUUID(), mediaIds: [randomUUID()], narrationId: randomUUID(), rightsConfirmed: true };
  assert.equal(parsePostInput({ ...base, domainId: 'nails' }).domainId, 'nails');
  assert.throws(() => parsePostInput({ ...base, domainId: 'Not a domain!' }), /not available/);
  // Switched on but with no categories or ranking: still closed.
  await sql.query("UPDATE content_domains SET active=true WHERE id='nails'");
  await assert.rejects(assertOpenDomain(sql, 'nails'), /not open for posts/);
  await sql.query("UPDATE content_domains SET style_categories=ARRAY['Gel'] WHERE id='nails'");
  await assert.rejects(assertOpenDomain(sql, 'nails'), /not open for posts/);
  assert.deepEqual((await openDomains(sql)).map(domain => domain.id), ['hair']);
  await sql.query("UPDATE content_domains SET active=false, style_categories='{}' WHERE id='nails'");
});

test('staff add a domain and its categories, publish a ranking, then switch it on, with no code (M-110)', async () => {
  const admin = await person('Domains admin', 'admin');
  const moderator = await person('Domains moderator', 'moderator');
  const member = await person('Domains member');
  const list: any = await domains.overview(moderator);
  assert.equal(list.domains.length, 20);
  assert.deepEqual(list.domains[0], { id: 'hair', name: 'Hair', active: true, ready: true, open: true,
    styleCategories: ['Braids', 'Natural', 'Cuts', 'Locs', 'Silk press', 'Colour', 'Wigs', 'Hair care'], keywordImports: 0, rankings: 0, posts: 0, changedAt: null, changedBy: null });
  await assert.rejects(domains.overview(member), /review role/);
  await assert.rejects(domains.create(moderator, { name: 'Lashes' }), /admin role/);
  assert.throws(() => domainIdFromName('123'), /starts with a letter/);
  assert.equal(domainIdFromName('Lashes & Brows'), 'lashes-brows');
  assert.deepEqual(parseStyleCategories([' Classic ', 'classic', '', 'Volume']), ['Classic', 'Volume']);

  const created: any = await domains.create(admin, { name: 'Lashes & Brows', styleCategories: ['Classic', 'Volume', 'Brow lamination'] });
  assert.equal(created.domain, 'lashes-brows');
  const added = created.domains.at(-1);
  assert.equal(added.name, 'Lashes & Brows');
  assert.equal(added.active, false);
  assert.equal(added.ready, false);
  await assert.rejects(domains.create(admin, { name: 'lashes & brows' }), /already exists/);
  // Categories alone are not enough: a published ranking is needed.
  await assert.rejects(domains.update(admin, 'lashes-brows', { active: true }), /isn’t ready yet/);
  await sql.query(`INSERT INTO ranking_lists(domain_id,topic,audience,country_code,year,method,status,created_by,updated_by,published_at)
    VALUES('lashes-brows','lash styles','everyone','GH',2025,'external','published',$1,$1,now())`, [admin.identityId]);
  const opened: any = await domains.update(admin, 'lashes-brows', { active: true });
  const row = opened.domains.find((item: any) => item.id === 'lashes-brows');
  assert.equal(row.open, true);
  assert.equal(row.rankings, 1);
  assert.equal(row.changedBy, 'Domains admin');
  assert.deepEqual((await openDomains(sql)).map(domain => domain.id), ['hair', 'lashes-brows']);
  await assertOpenDomain(sql, 'lashes-brows', 'Volume');
  // An open domain keeps at least one category.
  await assert.rejects(domains.update(admin, 'lashes-brows', { styleCategories: [] }), /Keep at least one style category/);
  const renamed: any = await domains.update(admin, 'lashes-brows', { name: 'Lashes', styleCategories: ['Classic', 'Hybrid'] });
  assert.deepEqual(renamed.domains.find((item: any) => item.id === 'lashes-brows').styleCategories, ['Classic', 'Hybrid']);
  // With two open, Hair can go off; then the last open one cannot.
  await domains.update(admin, 'hair', { active: false });
  await assert.rejects(domains.update(admin, 'lashes-brows', { active: false }), /at least one domain on/);
  await domains.update(admin, 'hair', { active: true });
  await assert.rejects(domains.update(moderator, 'hair', { active: false }), /admin role/);
  await assert.rejects(domains.update(admin, 'weather', { active: true }), /does not exist/);
  await assert.rejects(domains.update(admin, 'hair', { active: 'yes' }), /on or off/);
  const audits = (await sql.query("SELECT metadata FROM audit_events WHERE action='admin.content_domain' ORDER BY created_at")).rows as any[];
  assert.ok(audits.length >= 5);
  assert.deepEqual(audits[0].metadata.created, { name: 'Lashes & Brows', styleCategories: ['Classic', 'Volume', 'Brow lamination'] });
  // A no-op change is not audited.
  const count = audits.length;
  await domains.update(admin, 'hair', { active: true });
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE action='admin.content_domain'")).rows[0].n, count);
});
