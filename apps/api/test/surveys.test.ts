import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { SurveyService, parseQuestion, shareOf, pruneSurveyAnswers, RESULTS_FLOOR, WEEK_DAYS } from '../dist/surveys/surveys.js';

// M-134: quick questions (migrations 0095-0097).
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
let clock = Date.parse('2026-12-21T12:00:00Z');
const service = new SurveyService(database, () => clock);
const actor = (displayName: string, kind = 'personal') => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName, kind });
const admin = actor('Survey admin');
const ama = actor('Ama Member');
const salon = actor('Salon Ltd', 'organization');
const member = (a: { accountId: string }) => ({ accountId: a.accountId, visitorHash: null });
const guest = (n: number) => ({ accountId: null, visitorHash: n.toString(16).padStart(32, '0') });
const PRICE = '9a5e0b1e-0002-4b34-9d1a-5e0b1e000002';
const RANKING = '9a5e0b1e-0008-4b34-9d1a-5e0b1e000008';
const CLIENTS = '9a5e0b1e-0009-4b34-9d1a-5e0b1e000009';

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const [index, account] of [admin, ama, salon].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan,country) VALUES($1,$2,$3,'Free','GH')", [account.accountId, account.kind, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `survey${index}@example.test`]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
});

test('the starting bank is in place, with data and booking questions off', async () => {
  const rows = (await sql.query('SELECT placements, active FROM survey_questions')).rows as { placements: string[]; active: boolean }[];
  assert.equal(rows.length, 12);
  assert.ok(rows.filter(r => r.placements.includes('data') || r.placements.includes('after_booking')).every(r => !r.active));
});

test('questions are checked before they are saved', () => {
  const ok = parseQuestion({ prompt: 'Which braid lasts longest?', choices: ['Knotless', { label: 'Box braids' }], placements: ['rankings'], audience: 'everyone' });
  assert.deepEqual(ok.choices.map(c => c.key), ['knotless', 'box_braids']);
  assert.equal(ok.active, false);
  assert.throws(() => parseQuestion({ prompt: 'Hm?', choices: ['a', 'b'], placements: ['plans'], audience: 'everyone' }), /5 to 140/);
  assert.throws(() => parseQuestion({ prompt: 'Pick one please', choices: ['Only one'], placements: ['plans'], audience: 'everyone' }), /2 to 6/);
  assert.throws(() => parseQuestion({ prompt: 'Pick one please', choices: ['Same', 'same'], placements: ['plans'], audience: 'everyone' }), /same/);
  assert.throws(() => parseQuestion({ prompt: 'Pick one please', choices: ['a', 'b'], placements: ['moon'], audience: 'everyone' }), /Unknown place/);
  assert.throws(() => parseQuestion({ prompt: 'Pick one please', choices: ['a', 'b'], placements: ['plans'], audience: 'visitors', sensitive: true }), /never to visitors/);
});

test('shares show only once enough people answered', () => {
  const choices = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }];
  assert.deepEqual(shareOf(choices, { a: 3 }), { total: 3, enough: false, floor: RESULTS_FLOOR, shares: [] });
  assert.deepEqual(shareOf(choices, { a: 16, b: 9 }).shares.map(s => s.percent), [64, 36]);
});

test('a member gets one question, then none for a week; a business sees business questions', async () => {
  const first = await service.next(member(ama), 'plans');
  assert.ok(first.question);
  assert.equal((await service.next(member(ama), 'business')).question?.id, PRICE, 'business-only questions are not for a personal member');
  const answered = await service.answer(member(ama), { question: first.question!.id, placement: 'plans', choice: first.question!.choices[0].key });
  assert.equal(answered.recorded, true);
  assert.ok(answered.until);
  const later = await service.next(member(ama), 'promote');
  assert.equal(later.question, null);
  assert.equal(later.until, answered.until);
  // Another answer inside the week is not recorded, and is not an error.
  const second = await service.answer(member(ama), { question: '9a5e0b1e-0003-4b34-9d1a-5e0b1e000003', placement: 'promote', choice: 'sales' });
  assert.equal(second.recorded, false);
  clock += WEEK_DAYS * 86400000 + 1000;
  const next = await service.next(member(ama), 'plans');
  assert.ok(next.question && next.question.id !== first.question!.id, 'an answered question is not asked again');
  const business = await service.next(member(salon), 'business');
  assert.equal(business.question?.id, CLIENTS);
});

test('a skip counts for the week, records no choice and shows no results', async () => {
  const result = await service.answer(member(salon), { question: CLIENTS, placement: 'business', skip: true });
  assert.equal(result.recorded, true);
  assert.equal(result.results, null);
  assert.equal((await service.next(member(salon), 'business')).question, null);
  const row = (await sql.query('SELECT choice, skipped, kind, country FROM survey_answers WHERE account_id=$1', [salon.accountId])).rows[0] as any;
  assert.deepEqual(row, { choice: null, skipped: true, kind: 'organization', country: 'GH' });
});

test('visitors answer everyone-questions only, once each; members-only questions refuse them', async () => {
  const q = await service.next(guest(1), 'rankings');
  assert.equal(q.question?.id, RANKING);
  assert.equal((await service.next(guest(1), 'plans')).question, null);
  await assert.rejects(service.answer(guest(1), { question: PRICE, placement: 'plans', choice: 'zero' }), /not for this account/);
  await assert.rejects(service.answer(guest(1), { question: RANKING, placement: 'rankings', choice: 'maybe' }), /one of the answers/);
  await assert.rejects(service.answer(guest(1), { question: RANKING, placement: 'plans', choice: 'one' }), /no longer asked/);
  assert.equal((await service.answer(guest(1), { question: RANKING, placement: 'rankings', choice: 'one' })).recorded, true);
  assert.equal((await service.answer(guest(1), { question: RANKING, placement: 'rankings', choice: 'no' })).recorded, false);
  assert.equal((await service.next(guest(1), 'rankings')).question, null);
});

test('results reach members only from the floor, and a switched-off question is not asked', async () => {
  for (let n = 2; n <= RESULTS_FLOOR; n++) await service.answer(guest(n), { question: RANKING, placement: 'rankings', choice: n % 4 === 0 ? 'no' : 'several' });
  const last = await service.answer(guest(999), { question: RANKING, placement: 'rankings', choice: 'want' });
  assert.equal(last.results?.enough, true);
  assert.equal(last.results?.total, RESULTS_FLOOR + 1);
  const page = await service.results('1');
  assert.deepEqual(page.items.map(i => i.id), [RANKING]);
  await assert.rejects(service.adminUpdate(member(ama) as any, RANKING, { active: false }), /admin role/);
  await service.adminUpdate({ ...admin } as any, RANKING, { active: false });
  assert.equal((await service.next(guest(5000), 'rankings')).question, null);
});

test('admins see counts, add questions, and cannot change the answers of an answered question', async () => {
  const list = await service.adminList(admin as any);
  const ranking = list.questions.find(q => q.id === RANKING)!;
  assert.equal(ranking.answered, RESULTS_FLOOR + 1);
  assert.equal(ranking.visitors, RESULTS_FLOOR + 1);
  await assert.rejects(service.adminUpdate(admin as any, RANKING, { prompt: 'Did you wear one of these?', choices: ['Yes', 'No'], placements: ['rankings'], audience: 'everyone' }), /reworded but not added/);
  await service.adminUpdate(admin as any, RANKING, { prompt: 'Did you wear one of these this year?', choices: [{ key: 'several', label: 'Yes, a few' }, { key: 'one', label: 'Yes, one' }, { key: 'want', label: 'Not yet' }, { key: 'no', label: 'No' }], placements: ['rankings'], audience: 'everyone', active: true });
  const { id } = await service.adminCreate(admin as any, { prompt: 'Sensitive check here', choices: ['Yes', 'No'], placements: ['after_save'], audience: 'members', sensitive: true, active: true, sort: 0 });
  const audits = (await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE action='admin.survey_question'")).rows[0] as any;
  assert.equal(audits.n, 3);
  // Sensitive questions only after the member's own opt-in.
  clock += WEEK_DAYS * 86400000 + 1000;
  assert.notEqual((await service.next(member(ama), 'after_save')).question?.id, id);
  const settings = await service.updateSettings(ama as any, { sensitive: true });
  assert.equal(settings.sensitive, true);
  assert.equal((await service.next(member(ama), 'after_save')).question?.id, id);
  await service.updateSettings(ama as any, { on: false });
  assert.deepEqual(await service.next(member(ama), 'after_save'), { question: null, off: true });
});

test('answers older than 63 months are pruned', async () => {
  await sql.query("UPDATE survey_answers SET created_at = now() - interval '64 months' WHERE visitor_hash=$1", [guest(2).visitorHash]);
  assert.equal(await pruneSurveyAnswers(sql), 1);
});
