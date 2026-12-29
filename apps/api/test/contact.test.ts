import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { AdminService } from '../dist/admin/admin.service.js';
import { ContactService, parseContact, newReference, pruneContactMessages, sendDueContactAnswers } from '../dist/contact/contact.js';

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
  for (const link of ['//evil.example/x', '/\\evil.example', 'https://matlao.com//evil.example']) assert.throws(() => parseContact({ topic: 'other', message: 'Hello there team', link }, true), /Matlao page/);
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

test('a visitor is emailed the answer once, with retries, and reopening cancels it (M-146)', async () => {
  const sent = await service.send(null, { topic: 'business', message: 'Do you sell <b>wigs</b> in Kumasi?', email: 'visitor@example.com', name: 'Kofi' });
  const id = ((await sql.query('SELECT id FROM contact_messages WHERE reference=$1', [sent.reference])).rows[0] as any).id;
  const row = async () => (await service.inbox(admin, 'all')).items.find((i: any) => i.id === id) as any;
  const mails: any[] = [];
  const run = (send: any = async (mail: any) => { mails.push(mail); }) => sendDueContactAnswers(sql as any, { send, origin: 'https://matlao.example' });
  const due = () => sql.query('UPDATE contact_messages SET email_due_at=now() WHERE id=$1 AND email_due_at IS NOT NULL', [id]);
  // Mail not set up: the answer is only recorded, as before.
  assert.equal((await service.inbox(admin, 'all')).mailReady, false);
  assert.equal((await service.handle(admin, id, { status: 'answered', reply: 'Told them by hand.' })).emailed, false);
  assert.equal(await run(), 0);
  await sql.query("INSERT INTO platform_settings(key,value) VALUES('mailer','{\"ready\":true}')");
  // Saving the same words again sends nothing; new words are emailed.
  assert.equal((await service.handle(admin, id, { status: 'answered', reply: 'Told them by hand.' })).emailed, false);
  assert.equal((await service.handle(admin, id, { status: 'answered', reply: 'Yes, at <our> Kumasi desk.' })).emailed, true);
  assert.equal((await row()).answerEmail, 'waiting');
  await service.handle(admin, id, { status: 'open' });
  assert.equal(await run(), 0, 'reopening cancels it');
  assert.equal((await service.handle(admin, id, { status: 'answered', reply: 'Yes, at <our> Kumasi desk.' })).emailed, true);
  assert.equal(await run(async () => { throw new Error('mail refused'); }), 0);
  assert.equal(await run(), 0, 'waits before trying again');
  await due();
  assert.equal(await run(), 1);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'visitor@example.com');
  assert.ok(mails[0].subject.includes(sent.reference));
  assert.ok(mails[0].text.includes('Yes, at <our> Kumasi desk.') && mails[0].html.includes('Yes, at &lt;our&gt; Kumasi desk.') && !mails[0].html.includes('<b>'));
  assert.equal((await row()).answerEmail, 'sent');
  await due();
  assert.equal(await run(), 0, 'never twice');
  // Words sent by hand later are not shown as emailed.
  await sql.query("UPDATE platform_settings SET value='{\"ready\":false}' WHERE key='mailer'");
  await service.handle(admin, id, { status: 'answered', reply: 'Changed by hand.' });
  assert.equal((await row()).answerEmail, null);
  await sql.query("UPDATE platform_settings SET value='{\"ready\":true}' WHERE key='mailer'");
  // Five failures stop, staff see it, and saving again tries again.
  await service.handle(admin, id, { status: 'answered', reply: 'A correction.' });
  for (let i = 0; i < 6; i++) { await due(); await run(async () => { throw new Error('mail refused'); }); }
  assert.equal((await row()).answerEmail, 'failed');
  assert.equal((await service.handle(admin, id, { status: 'answered', reply: 'A correction.' })).emailed, true);
  assert.equal(await run(), 1);
  // A member's answer stays in Matlao.
  const member = await service.send(ama, { topic: 'other', message: 'Members read it in Matlao.' });
  const memberId = ((await sql.query('SELECT id FROM contact_messages WHERE reference=$1', [member.reference])).rows[0] as any).id;
  assert.equal((await service.handle(admin, memberId, { status: 'answered', reply: 'Here you go.' })).emailed, false);
  await sql.query('DELETE FROM contact_messages WHERE id=ANY($1::uuid[])', [[id, memberId]]);
});

test('sending again after a lost answer finds the same message, and only for the person who wrote it (M-196)', async () => {
  const value = { topic: 'other', message: 'The answer never came back to my phone.', clientRequestId: randomUUID() };
  const first = await service.send(ama, value);
  assert.deepEqual(await service.send(ama, value), first);
  await assert.rejects(service.send(null, { ...value, email: 'someone@example.com' }), /already sent/);
  await assert.rejects(service.send(ama, { ...value, clientRequestId: 'x' }), /out of date/);
  assert.equal((await sql.query('SELECT 1 FROM contact_messages WHERE id=$1', [value.clientRequestId])).rows.length, 1);
  // Two staff have it open. The first answers; the second is told, and the answer stays.
  const seen = { seenHandledAt: null };
  await service.handle(moderator, value.clientRequestId, { status: 'answered', reply: 'Here is the first answer.', ...seen });
  await assert.rejects(service.handle(admin, value.clientRequestId, { status: 'answered', reply: 'A second answer.', ...seen }), /Someone else on the team/);
  const row = (await service.inbox(admin, 'answered')).items.find((i: any) => i.id === value.clientRequestId)!;
  assert.equal(row.reply, 'Here is the first answer.');
  // As the page sends it back: a date in JSON.
  await service.handle(admin, value.clientRequestId, { status: 'answered', reply: 'A corrected answer.', seenHandledAt: new Date(row.answeredAt!).toISOString() });
  await sql.query('DELETE FROM contact_messages WHERE id=$1', [value.clientRequestId]);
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

test('M-215: a waiting safety message comes first whatever the plan, and the Overview counts what waits', async () => {
  const overview: any = new AdminService(database);
  const count = async (who = moderator) => (await overview.attentionSummary(who)).contact;
  const before = await count();
  const ultra = actor('Ultra Member');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,country) VALUES($1,'personal',$2,'Ultra','GH')", [ultra.accountId, ultra.displayName]);
  const top = await service.send(ultra, { topic: 'payments', message: 'Ultra member asks about a payment.' });
  const topSafety = await service.send(ultra, { topic: 'safety', message: 'Ultra member reports somebody.' });
  const freeSafety = await service.send(ama, { topic: 'safety', message: 'Free member reports a threat.' });
  const visitorSafety = await service.send(null, { topic: 'safety', message: 'A visitor reports a stolen photo.', email: 's@example.com' });
  const sent = [top, topSafety, freeSafety, visitorSafety].map((m) => m.reference);
  for (const [index, reference] of [visitorSafety, freeSafety, topSafety, top].map((m) => m.reference).entries())
    await sql.query('UPDATE contact_messages SET created_at=now() - make_interval(mins => $2::int) WHERE reference=$1', [reference, 10 - index]);
  const listed = async (status: string, sort?: string) => (await service.inbox(moderator, status, sort)).items.map((i: any) => i.reference).filter((r: string) => sent.includes(r));
  assert.deepEqual(await listed('open'), [visitorSafety.reference, freeSafety.reference, topSafety.reference, top.reference], 'the oldest safety message first, never the plan');
  assert.deepEqual(await count(), { safety: before.safety + 3, total: before.total + 4 });
  assert.deepEqual(await count(admin), await count());
  await assert.rejects(count(ama), { status: 403 });
  for (const reference of sent) {
    const id = ((await sql.query('SELECT id FROM contact_messages WHERE reference=$1', [reference])).rows[0] as any).id;
    await service.handle(admin, id, { status: 'closed' });
  }
  assert.deepEqual(await count(), before, 'handled messages no longer count');
  assert.deepEqual((await listed('closed')).slice(0, 2), [topSafety.reference, top.reference], 'once handled, the plan orders them as before');
  await sql.query('DELETE FROM contact_messages WHERE reference=ANY($1::text[])', [sent]);
});

test('M-215: shop staff read and answer messages about orders, and nothing else in Contact', async () => {
  const sena = actor('Sena Shop');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,country) VALUES($1,'personal',$2,'Free','GH')", [sena.accountId, sena.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [sena.identityId, 'https://users.example.test', sena.identityId, sena.accountId, sena.displayName, 'sena@example.test']);
  await assert.rejects(service.inbox(sena), { status: 403 });
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'shop')", [sena.identityId]);
  const topics = ['safety', 'privacy', 'payments', 'account', 'not_working', 'business', 'other'];
  const closed: string[] = [];
  for (const topic of topics) closed.push((await service.send(ama, { topic, message: `A private message about ${topic}.` })).reference);
  const mine = (await service.send(ama, { topic: 'orders', message: 'I want to return the comb I bought.' })).reference;
  const visitor = (await service.send(null, { topic: 'orders', message: 'Where is the parcel I paid for?', email: 'buyer@example.com' })).reference;
  const idOf = async (reference: string) => ((await sql.query('SELECT id FROM contact_messages WHERE reference=$1', [reference])).rows[0] as any).id;

  for (const status of ['open', 'answered', 'closed', 'all']) for (const sort of ['plan', 'date']) for (const who of ['all', 'first', 'returning'])
    assert.ok((await service.inbox(sena, status, sort, who)).items.every((i: any) => i.topic === 'orders'), `${status} ${sort} ${who}`);
  const inbox = await service.inbox(sena, 'open');
  assert.deepEqual(inbox.items.map((i: any) => i.reference), [mine, visitor]);
  assert.deepEqual([inbox.counts.open, inbox.topics.map((t: any) => t.key)], [2, ['orders']]);
  const [member, guest] = inbox.items as any[];
  assert.deepEqual([member.email, member.member.messages, member.firstMessage], [null, 1, true], 'no sign-in email, and nothing about other messages');
  assert.equal(guest.email, 'buyer@example.com', 'a visitor is answered by email');
  const overview: any = new AdminService(database);
  assert.deepEqual((await overview.attentionSummary(sena)).contact, { safety: 0, total: 2 });

  for (const reference of closed) for (const step of [{ status: 'closed' }, { status: 'answered', reply: 'Not mine to answer.' }])
    await assert.rejects(service.handle(sena, await idOf(reference), step), { status: 404 });
  assert.equal((await sql.query("SELECT 1 FROM contact_messages WHERE reference=ANY($1::text[]) AND status='open' AND reply IS NULL", [closed])).rows.length, topics.length, 'nothing changed');
  assert.equal((await service.handle(sena, await idOf(mine), { status: 'answered', reply: 'Send it back within 7 days.' })).notified, true);
  assert.equal((await service.mine(ama)).items.find((i: any) => i.reference === mine)!.reply, 'Send it back within 7 days.');

  // Together with the moderator role everything opens; without a role nothing does.
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [sena.identityId]);
  assert.ok((await service.inbox(sena, 'open')).items.some((i: any) => i.topic === 'safety'));
  await sql.query("UPDATE staff_roles SET role='finance' WHERE identity_id=$1 AND role='moderator'", [sena.identityId]);
  await sql.query("DELETE FROM staff_roles WHERE identity_id=$1 AND role='shop'", [sena.identityId]);
  await assert.rejects(service.inbox(sena), { status: 403 });
  await assert.rejects(service.handle(sena, await idOf(visitor), { status: 'closed' }), { status: 403 });
  await sql.query('DELETE FROM contact_messages WHERE reference=ANY($1::text[])', [[...closed, mine, visitor]]);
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
