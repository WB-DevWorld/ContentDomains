import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContactService, parseContact, newReference, pruneContactMessages } from '../dist/contact/contact.js';

// M-137: Contact Matlao (migration 0100).
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const service = new ContactService(database);
const actor = (displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName, kind: 'personal' });
const admin = actor('Contact admin');
const moderator = actor('Contact moderator');
const ama = actor('Ama Member');

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const [index, account] of [admin, moderator, ama].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan,country) VALUES($1,'personal',$2,'Free','GH')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `contact${index}@example.test`]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [moderator.identityId]);
});

test('references are easy to read and fit the table rule', () => {
  for (let i = 0; i < 200; i++) assert.match(newReference(), /^MT-[2-9A-HJKMNP-Z]{6}$/);
});

test('the form is checked: a visitor needs an email, links stay on Matlao', () => {
  const ok = parseContact({ topic: 'payments', message: '  My plan payment\r\n\r\n\r\nwent twice  ', link: '/plans/' }, true);
  assert.equal(ok.message, 'My plan payment\n\nwent twice');
  assert.equal(ok.email, null);
  assert.throws(() => parseContact({ topic: 'moon', message: 'Hello there team' }, true), /Choose what/);
  assert.throws(() => parseContact({ topic: 'other', message: 'Hi' }, true), /at least 10/);
  assert.throws(() => parseContact({ topic: 'other', message: 'Hello there team' }, false), /Add your email/);
  assert.throws(() => parseContact({ topic: 'other', message: 'Hello there team', email: 'nope' }, false), /Check your email/);
  assert.throws(() => parseContact({ topic: 'other', message: 'Hello there team', link: 'https://evil.example/x' }, true), /Matlao page/);
  assert.equal(parseContact({ topic: 'other', message: 'Hello there team', link: 'https://www.matlao.com/post/1' }, true).link, 'https://www.matlao.com/post/1');
  assert.equal(parseContact({ topic: 'other', message: 'Hello there team', email: 'Ama@Example.com ' }, false).email, 'ama@example.com');
});

test('a member writes, staff answer, the member sees it in Matlao', async () => {
  const sent = await service.send(ama, { topic: 'not_working', message: 'The save button does nothing on my phone.' });
  assert.match(sent.reference, /^MT-/);
  assert.equal(sent.answerIn, 'matlao');
  const inbox = await service.inbox(admin, 'open');
  const item = inbox.items.find((i: any) => i.reference === sent.reference)!;
  assert.equal(item.member.displayName, 'Ama Member');
  assert.equal(item.member.plan, 'Free');
  assert.equal(item.member.country, 'GH');
  assert.equal(item.member.messages, 1);
  assert.equal(item.member.deactivated, false);
  assert.equal(item.email, 'contact2@example.test', 'staff see the member sign-in email');
  assert.equal(inbox.counts.open >= 1, true);
  await assert.rejects(service.handle(moderator, item.id, { status: 'answered' }), /Write the answer/);
  const done = await service.handle(moderator, item.id, { status: 'answered', reply: 'Fixed now, thank you for telling us.' });
  assert.equal(done.notified, true);
  const note = (await sql.query("SELECT title, body, kind FROM notifications WHERE account_id=$1", [ama.accountId])).rows as any[];
  assert.equal(note.length, 1);
  assert.equal(note[0].kind, 'contact');
  assert.match(note[0].title, new RegExp(sent.reference));
  const mine = await service.mine(ama);
  assert.equal(mine.items[0].status, 'answered');
  assert.equal(mine.items[0].reply, 'Fixed now, thank you for telling us.');
  // Closing again with the same reply sends nothing new.
  assert.equal((await service.handle(admin, item.id, { status: 'answered', reply: 'Fixed now, thank you for telling us.' })).notified, false);
});

test('a visitor writes with an email; only admins and moderators see the inbox', async () => {
  const sent = await service.send(null, { topic: 'business', message: 'We would like to sponsor the braids ranking.', email: 'brand@example.com', name: 'Brand Co' });
  assert.equal(sent.answerIn, 'email');
  const inbox = await service.inbox(admin, 'open');
  const item = inbox.items.find((i: any) => i.reference === sent.reference)!;
  assert.equal(item.email, 'brand@example.com');
  assert.equal(item.member, null);
  await assert.rejects(service.inbox(ama, 'open'), /admin or moderator/);
  await assert.rejects(service.handle(ama, item.id, { status: 'closed' }), /admin or moderator/);
  assert.equal((await service.handle(admin, item.id, { status: 'closed' })).notified, false);
  await assert.rejects(service.handle(admin, randomUUID(), { status: 'closed' }), /does not exist/);
});

test('the inbox puts higher plans first, oldest first within each plan, and can show first messages only', async () => {
  const pro = actor('Pro Member');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,country) VALUES($1,'personal',$2,'Pro','GH')", [pro.accountId, pro.displayName]);
  await sql.query("UPDATE contact_messages SET created_at=now() - interval '1 day'");
  const free1 = await service.send(ama, { topic: 'other', message: 'Free member, first of two waiting.' });
  const visitor = await service.send(null, { topic: 'other', message: 'A visitor waiting as well.', email: 'v@example.com' });
  const free2 = await service.send(ama, { topic: 'other', message: 'Free member, second of two waiting.' });
  const proMsg = await service.send(pro, { topic: 'payments', message: 'Pro member, written last of all.' });
  for (const [index, ref] of [free1, visitor, free2, proMsg].entries())
    await sql.query("UPDATE contact_messages SET created_at=now() - make_interval(mins => $2::int) WHERE reference=$1", [ref.reference, 10 - index]);
  const byPlan = (await service.inbox(admin, 'open')).items.map((i: any) => i.reference);
  assert.deepEqual(byPlan, [proMsg.reference, free1.reference, free2.reference, visitor.reference]);
  const byDate = (await service.inbox(admin, 'open', 'date')).items.map((i: any) => i.reference);
  assert.deepEqual(byDate, [free1.reference, visitor.reference, free2.reference, proMsg.reference]);
  const first = (await service.inbox(admin, 'all', 'date', 'first')).items.map((i: any) => i.reference);
  assert.ok(first.includes(proMsg.reference) && first.includes(visitor.reference));
  assert.ok(!first.includes(free1.reference), 'Ama wrote before, so this is not her first message');
  const returning = (await service.inbox(admin, 'open', 'plan', 'returning')).items.map((i: any) => i.reference);
  assert.deepEqual(returning, [free1.reference, free2.reference]);
  for (const ref of [free1, visitor, free2, proMsg]) {
    const id = (await sql.query('SELECT id FROM contact_messages WHERE reference=$1', [ref.reference])).rows[0] as any;
    await service.handle(admin, id.id, { status: 'closed' });
  }
});

test('old handled messages are swept; open ones wait for staff', async () => {
  await sql.query("UPDATE contact_messages SET handled_at=now()-interval '25 months', created_at=now()-interval '25 months'");
  await service.send(null, { topic: 'other', message: 'An old question nobody answered.', email: 'a@example.com' });
  await sql.query("UPDATE contact_messages SET created_at=now()-interval '30 months' WHERE status='open'");
  const removed = await pruneContactMessages(sql);
  assert.equal(removed, 6, 'every answered or closed message from the earlier tests');
  const left = (await sql.query('SELECT status FROM contact_messages')).rows as any[];
  assert.deepEqual(left.map(r => r.status), ['open']);
});
