import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContentDomainsService, assertOpenDomain, openDomains } from '../dist/content/content-domains.js';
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

test('Studio is offered only switched-on, ready domains; today that is Hair (M-110)', async () => {
  assert.deepEqual(await openDomains(sql), [{ id: 'hair', name: 'Hair' }]);
  await assertOpenDomain(sql, 'hair');
  await assert.rejects(assertOpenDomain(sql, 'nails'), /not open for posts/);
  // The policy accepts any reference domain id; the service decides whether it is open.
  assert.equal(parsePostInput({ clientRequestId: 'x', collectionId: randomUUID(), domainId: 'nails', placeId: randomUUID(), mediaIds: [randomUUID()], narrationId: randomUUID(), rightsConfirmed: true }).domainId, 'nails');
  assert.throws(() => parsePostInput({ clientRequestId: 'x', collectionId: randomUUID(), domainId: 'weather', placeId: randomUUID(), mediaIds: [randomUUID()], narrationId: randomUUID(), rightsConfirmed: true }), /not available/);
  // Switched on in the table but not ready: still closed.
  await sql.query("UPDATE content_domains SET active=true WHERE id='nails'");
  await assert.rejects(assertOpenDomain(sql, 'nails'), /not open for posts/);
  assert.deepEqual((await openDomains(sql)).map(domain => domain.id), ['hair']);
  await sql.query("UPDATE content_domains SET active=false WHERE id='nails'");
});

test('admins switch ready domains, never a not-ready one or the last open one; staff read; members cannot', async () => {
  const admin = await person('Domains admin', 'admin');
  const moderator = await person('Domains moderator', 'moderator');
  const member = await person('Domains member');
  const list: any = await domains.overview(moderator);
  assert.equal(list.domains.length, 20);
  assert.deepEqual(list.domains[0], { id: 'hair', name: 'Hair', active: true, ready: true, open: true, posts: 0, changedAt: null, changedBy: null });
  assert.equal(list.domains.find((row: any) => row.id === 'nails').ready, false);
  await assert.rejects(domains.overview(member), /review role/);
  await assert.rejects(domains.update(moderator, 'hair', { active: false }), /admin role/);
  await assert.rejects(domains.update(admin, 'nails', { active: true }), /isn’t ready yet/);
  await assert.rejects(domains.update(admin, 'hair', { active: false }), /at least one domain on/);
  await assert.rejects(domains.update(admin, 'weather', { active: true }), /does not exist/);
  await assert.rejects(domains.update(admin, 'hair', { active: 'yes' }), /on or off/);
  // Switching Hair on again is a no-op: nothing changes and nothing is audited.
  await domains.update(admin, 'hair', { active: true });
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE action='admin.content_domain'")).rows[0].n, 0);
  // Switching a ready domain off is recorded under the admin's name (simulated with a second ready row).
  await sql.query("UPDATE content_domains SET active=true WHERE id='nails'");
  const nailsOff: any = await domains.update(admin, 'nails', { active: false });
  const nails = nailsOff.domains.find((row: any) => row.id === 'nails');
  assert.equal(nails.active, false);
  assert.equal(nails.changedBy, 'Domains admin');
  const audit = (await sql.query("SELECT metadata FROM audit_events WHERE action='admin.content_domain'")).rows[0] as any;
  assert.deepEqual(audit.metadata, { domain: 'nails', before: true, after: false });
});
