import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { UsersService } from '../dist/admin/users.service.js';
import { StaffRequestsService } from '../dist/admin/staff-requests.js';

const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const users = new UsersService(database as any);
const requests = new StaffRequestsService(database as any);
const actor = (plan: string, displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan, displayName });
const administrator = actor('Free', 'Users test administrator');
const moderator = actor('Free', 'Users test moderator');
const member = actor('Free', 'Ama Mensah');
const second = actor('Free', 'Users test second admin');

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0010_account_profiles.sql', '0015_moderation.sql', '0017_managed_accounts.sql', '0043_write_limits.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0064_member_names_staff_requests.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  for (const [index, account] of [administrator, moderator, member, second].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `person${index}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin'),($2,'moderator')", [administrator.identityId, moderator.identityId]);
});

test('only admins list users, with sign-ins, plans and staff roles, and can search (M-040)', async () => {
  const all: any = await users.list(administrator, {});
  assert.equal(all.total, 4);
  const admin = all.items.find((item: any) => item.id === administrator.accountId);
  assert.deepEqual(admin.people[0].staffRoles, ['admin']);
  assert.equal(admin.people[0].email, 'person0@example.test');
  const found: any = await users.list(administrator, { q: 'mensah' });
  assert.deepEqual(found.items.map((item: any) => item.id), [member.accountId]);
  const byEmail: any = await users.list(administrator, { q: 'person1@' });
  assert.deepEqual(byEmail.items.map((item: any) => item.id), [moderator.accountId]);
  assert.equal(((await users.list(administrator, { q: '100%' })) as any).items.length, 0);
  await assert.rejects(users.list(moderator, {}), /admin role/);
  await assert.rejects(users.list(member, {}), /admin role/);
});

test('a real member’s plan change waits for a second admin; one admin confirms twice (M-040, M-109)', async () => {
  await assert.rejects(users.setPlan(moderator, member.accountId, { plan: 'Ultra', reason: 'Testing access' }), /admin role/);
  await assert.rejects(users.setPlan(administrator, member.accountId, { plan: 'Gold', reason: 'Testing access' }), /Choose a plan/);
  await assert.rejects(users.setPlan(administrator, member.accountId, { plan: 'Ultra' }), /Reason/);
  await assert.rejects(users.setPlan(administrator, randomUUID(), { plan: 'Ultra', reason: 'Testing access' }), /not found/);
  const asked: any = await users.setPlan(administrator, member.accountId, { plan: 'Ultra', reason: 'Staff test account' });
  assert.deepEqual([asked.pending, asked.changed, asked.account.plan], [true, false, 'Free']);
  await assert.rejects(users.setPlan(administrator, member.accountId, { plan: 'Pro', reason: 'Again' }), /already waiting/);
  // Only admin: the same admin confirms a second time.
  await assert.rejects(requests.approve(moderator, asked.request.id, {}), /Only an admin/);
  await assert.rejects(requests.approve(administrator, asked.request.id, {}), /Confirm this change a second time/);
  const listed: any = await requests.list(administrator);
  assert.equal(listed.onlyAdmin, true);
  assert.equal(listed.pending[0].change.plan, 'Ultra');
  await requests.approve(administrator, asked.request.id, { confirmAgain: true });
  assert.equal((await sql.query('SELECT plan FROM accounts WHERE id=$1', [member.accountId])).rows[0].plan, 'Ultra');
  const audit = await sql.query("SELECT actor_id,metadata FROM audit_events WHERE action='admin.plan_changed' AND account_id=$1", [member.accountId]);
  assert.equal(audit.rows.length, 1);
  assert.equal((audit.rows[0] as any).actor_id, administrator.identityId);
  assert.equal((audit.rows[0] as any).metadata.paid, false);
  assert.equal((audit.rows[0] as any).metadata.reason, 'Staff test account');
  // With a second admin, the first cannot approve their own request; the second can.
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [second.identityId]);
  const again: any = await users.setPlan(administrator, member.accountId, { plan: 'Free', reason: 'Trial over' });
  await assert.rejects(requests.approve(administrator, again.request.id, { confirmAgain: true }), /Another admin/);
  await assert.rejects(requests.reject(second, again.request.id, {}), /Reason for declining/);
  await requests.reject(second, again.request.id, { note: 'Keep Ultra until Friday' });
  await assert.rejects(requests.approve(second, again.request.id, {}), /already decided/);
  assert.equal((await sql.query('SELECT plan FROM accounts WHERE id=$1', [member.accountId])).rows[0].plan, 'Ultra');
  const third: any = await users.setPlan(administrator, member.accountId, { plan: 'Plus', reason: 'Correction' });
  await requests.cancel(administrator, third.request.id);
  // A request that waited while the member's plan moved on is refused: it would undo what they paid for (M-196).
  const old: any = await users.setPlan(administrator, member.accountId, { plan: 'Basic', reason: 'Asked last week' });
  await sql.query("UPDATE accounts SET plan='Max' WHERE id=$1", [member.accountId]);
  await assert.rejects(requests.approve(second, old.request.id, {}), /asked when the account was on Ultra\. It is on Max now/);
  assert.equal((await sql.query('SELECT plan FROM accounts WHERE id=$1', [member.accountId])).rows[0].plan, 'Max');
  await requests.reject(second, old.request.id, { note: 'Out of date' });
  await sql.query("UPDATE accounts SET plan='Ultra' WHERE id=$1", [member.accountId]);
  // The member hears about the one change that was made, without the words staff wrote for staff.
  const told = (await sql.query("SELECT body FROM notifications WHERE account_id=$1 AND title='Matlao changed your plan'", [member.accountId])).rows as any[];
  assert.equal(told.length, 1);
  assert.match(told[0].body, /is now Ultra/);
  assert.doesNotMatch(told[0].body, /Staff test account/);
  // Staff roles stay out of reach of the running app: there is no grant method here.
  assert.equal(typeof (users as any).grantRole, 'undefined');
});

test('staff rename an account and clear a handle; the handle stays held 30 days (M-109)', async () => {
  await sql.query("UPDATE accounts SET handle='rude_handle' WHERE id=$1", [member.accountId]);
  await assert.rejects(requests.rename(member, member.accountId, { displayName: 'New name', reason: 'Abuse' }), /admin or moderator/);
  await assert.rejects(requests.rename(moderator, member.accountId, { displayName: 'Matlao Support', reason: 'Abuse' }), /kept for Matlao/);
  await requests.rename(moderator, member.accountId, { displayName: 'Ama M.', reason: 'Offensive name' });
  const row: any = (await sql.query('SELECT display_name,display_name_source FROM accounts WHERE id=$1', [member.accountId])).rows[0];
  assert.deepEqual([row.display_name, row.display_name_source], ['Ama M.', 'staff']);
  await requests.clearHandle(moderator, member.accountId, { reason: 'Offensive handle' });
  assert.equal((await sql.query('SELECT handle FROM accounts WHERE id=$1', [member.accountId])).rows[0].handle, null);
  const hold: any = (await sql.query("SELECT account_id,identity_id,reason FROM handle_holds WHERE handle='rude_handle'")).rows[0];
  assert.deepEqual([hold.account_id, hold.identity_id, hold.reason], [null, null, 'cleared_by_staff']);
  const notes = (await sql.query("SELECT title FROM notifications WHERE account_id=$1 AND title<>'Matlao changed your plan' ORDER BY created_at", [member.accountId])).rows.map((r: any) => r.title);
  assert.deepEqual(notes, ['Matlao changed your name', 'Matlao removed your @handle']);
  const actions = (await sql.query("SELECT action FROM audit_events WHERE account_id=$1 AND action LIKE 'staff.%' ORDER BY created_at", [member.accountId])).rows.map((r: any) => r.action);
  assert.deepEqual(actions, ['staff.account_renamed', 'staff.handle_cleared']);
});
