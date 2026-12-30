import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ForbiddenException } from '@nestjs/common';
import { CONTACTS_MAX, contactName, listContacts, removeContact, saveContact } from '../dist/content/contacts.js';
import { ContentController } from '../dist/content/content.controller.js';
import { InvitesService } from '../dist/auth/invites.js';
import { AccountDataService } from '../dist/content/account-data.js';
import { eraseAccountText } from '../dist/content/erase-text.js';

const pg = new PGlite();
const client = (connection: any) => ({ query: async (statement: string, params: unknown[] = []) => {
  const result = await connection.query(statement, params);
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
} });
const sql = client(pg);
const db: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const actor = (kind = 'personal') => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: 'Contact test', kind });
const ama = actor(), kofi = actor(), org = actor('organization'), managed = actor();
const invites = new InvitesService(db);
const settings = { inviteOnly: true, invitesPerMember: 3 };

before(async () => {
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter((name) => /^\d+.*\.sql$/.test(name)).sort()) await pg.exec(await readFile(new URL(file, migrations), 'utf8'));
  for (const person of [ama, kofi, org, managed]) {
    await sql.query('INSERT INTO accounts(id,kind,display_name,plan,managed) VALUES($1,$2,$3,$4,$5)', [person.accountId, person.kind, person.displayName, 'Free', person === managed]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://contacts.example.test', person.identityId, person.accountId, person.displayName]);
  }
});
after(async () => { await pg.close(); });

test('a person invited on WhatsApp is kept once, for the account that typed them only (M-216)', async () => {
  const first = await saveContact(db, ama, { name: '  Sample   Person ', number: '024 000 0001' });
  assert.deepEqual([first.name, first.number, first.code], ['Sample Person', '233240000001', null]);
  await sql.query("UPDATE account_contacts SET last_invited_at=now()-interval '2 days'");
  const again = await saveContact(db, ama, { name: 'Sample P.', number: '+233 24 000 0001' });
  assert.deepEqual([again.id, again.name], [first.id, 'Sample P.'], 'the same number renews the contact');
  assert.ok(Date.parse(again.lastInvitedAt) > Date.now() - 60_000);
  assert.deepEqual(await listContacts(db, kofi, {}), { contacts: [], next: null });
  await removeContact(db, kofi, first.id);
  assert.equal((await listContacts(db, ama, {})).contacts.length, 1, 'nobody else removes it');
  await removeContact(db, ama, first.id);
  await removeContact(db, ama, first.id);
  assert.deepEqual((await listContacts(db, ama, {})).contacts, []);
});

test('a missing name, a wrong number or a strange id is refused with words that help', async () => {
  await assert.rejects(saveContact(db, ama, { name: ' ', number: '0240000001' }), /person’s name/);
  await assert.rejects(saveContact(db, ama, { name: 'x'.repeat(81), number: '0240000001' }), /80 characters/);
  await assert.rejects(saveContact(db, ama, { name: 'Sample', number: '12' }), /the person’s WhatsApp number like/);
  await assert.rejects(saveContact(db, ama, { name: 'Sample' }), /WhatsApp number/);
  await assert.rejects(saveContact(db, ama, null), /person’s name/);
  await assert.rejects(removeContact(db, ama, 'x'), /Contact/);
  assert.equal(contactName('Ama\u0000\nK'), 'Ama K');
});

test('managed accounts keep no contacts, and someone who only looks at an organisation sees none', async () => {
  await assert.rejects(saveContact(db, managed, { name: 'Sample', number: '0240000001' }), ForbiddenException);
  const viewer = { ...org, identityId: kofi.identityId }, editor = { ...org, identityId: ama.identityId };
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'viewer'),($3,$2,'editor')", [kofi.identityId, org.accountId, ama.identityId]);
  const saved = await saveContact(db, editor, { name: 'Sample client', number: '0240000002' });
  await assert.rejects(listContacts(db, viewer, {}), ForbiddenException);
  await assert.rejects(saveContact(db, viewer, { name: 'Sample', number: '0240000003' }), ForbiddenException);
  await assert.rejects(removeContact(db, viewer, saved.id), ForbiddenException);
  const data = new AccountDataService(db);
  assert.deepEqual((await data.exportData(viewer) as any).contacts, []);
  assert.deepEqual((await data.exportData(editor) as any).contacts.map((one: any) => [one.name, one.whatsappNumber]), [['Sample client', '233240000002']]);
  assert.equal(await invites.namesContacts(viewer), false);
  assert.equal(await invites.namesContacts(editor), true);
});

test('a code sent to someone is marked with their name until it is used, and only for the sender', async () => {
  const codes = (await invites.mine(ama.identityId, settings, ama.accountId)).codes;
  assert.deepEqual(codes.map((one: any) => one.sentTo), [null, null, null]);
  const code = codes[1]!.code;
  assert.equal((await saveContact(db, ama, { name: 'Sample', number: '0240000004', code })).code, code);
  assert.equal((await saveContact(db, ama, { name: 'Sample', number: '0240000004' })).code, code, 'a later save without a code keeps it');
  // A second code to the same number does not free the first: that person still holds both.
  const second = codes[2]!.code;
  assert.equal((await saveContact(db, ama, { name: 'Sample', number: '0240000004', code: second })).code, second);
  assert.deepEqual((await invites.mine(ama.identityId, settings, ama.accountId)).codes.map((one: any) => one.sentTo), [null, 'Sample', 'Sample']);
  assert.equal((await saveContact(db, ama, { name: 'Sample', number: '0240000004', code })).code, code, 'the one sent last comes first');
  assert.deepEqual((await sql.query('SELECT invite_codes FROM account_contacts WHERE account_id=$1', [ama.accountId])).rows[0].invite_codes, [code, second]);
  // The same person acting for another account sees that both are taken, not by whom.
  assert.deepEqual((await invites.mine(ama.identityId, settings, org.accountId)).codes.map((one: any) => [one.sent, one.sentTo]), [[false, null], [true, null], [true, null]]);
  assert.deepEqual((await invites.mine(ama.identityId, settings, ama.accountId)).codes.map((one: any) => one.sentTo), [null, 'Sample', 'Sample']);
  assert.deepEqual((await invites.mine(ama.identityId, settings)).codes.map((one: any) => one.sentTo), [null, null, null], 'without an account nobody is named');
  // Somebody else's code is not marked, so nobody learns whether it exists.
  assert.equal((await saveContact(db, kofi, { name: 'Sample', number: '0240000005', code })).code, null);
  await sql.query('UPDATE invite_codes SET used_at=now(),used_by=$2 WHERE code=$1', [code, kofi.identityId]);
  assert.deepEqual((await invites.mine(ama.identityId, settings, ama.accountId)).codes.map((one: any) => [one.status, one.sentTo]), [['available', null], ['used', null], ['available', 'Sample']], 'who joined is not told');
  assert.equal((await listContacts(db, ama, {})).contacts[0]!.code, second, 'the other one can still be used');
});

test('a member keeps at most the limit, reads them a page at a time, and all go with the account', async () => {
  await sql.query('DELETE FROM account_contacts WHERE account_id=$1', [kofi.accountId]);
  await sql.query(`INSERT INTO account_contacts(id,account_id,name,whatsapp_number,last_invited_at)
    SELECT gen_random_uuid(),$1,'Sample '||n,'2332'||lpad(n::text,8,'0'),now()-make_interval(mins => n/2) FROM generate_series(1,${CONTACTS_MAX}) n`, [kofi.accountId]);
  await assert.rejects(saveContact(db, kofi, { name: 'One more', number: '+447700900123' }), /which is the most/);
  await saveContact(db, kofi, { name: 'Known', number: '+233200000001' });
  const seen = new Set<string>();
  let after: string | undefined, pages = 0;
  do {
    const page = await listContacts(db, kofi, after ? { after } : {});
    assert.ok(page.contacts.length <= 30);
    for (const one of page.contacts) { assert.equal(seen.has(one.id), false, 'nobody twice'); seen.add(one.id); }
    after = page.next ?? undefined; pages++;
  } while (after && pages < 50);
  assert.equal(seen.size, CONTACTS_MAX);
  await db.transaction((tx: any) => eraseAccountText(tx, kofi.accountId));
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM account_contacts WHERE account_id=$1', [kofi.accountId])).rows[0].n, 0);
});

test('saving and removing need a signed-in request that passes the CSRF check', async () => {
  const guarded = new (ContentController as any)({ saveContact: assert.fail, removeContact: assert.fail, contacts: assert.fail }, { assertMutation: async () => { throw new ForbiddenException('CSRF'); }, withDeletionCheck: async () => { throw new ForbiddenException('CSRF'); }, requireAccount: async () => { throw new ForbiddenException('Sign in'); } });
  await assert.rejects(guarded.saveContact({}, {}), /CSRF/);
  await assert.rejects(guarded.removeContact({}, randomUUID()), /CSRF/);
  await assert.rejects(guarded.contacts({}, {}), /Sign in/);
});
