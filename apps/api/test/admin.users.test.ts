import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { UsersService } from '../dist/admin/users.service.js';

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
const actor = (plan: string, displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan, displayName });
const administrator = actor('Free', 'Users test administrator');
const moderator = actor('Free', 'Users test moderator');
const member = actor('Free', 'Ama Mensah');

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0010_account_profiles.sql', '0015_moderation.sql', '0017_managed_accounts.sql', '0043_write_limits.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  for (const [index, account] of [administrator, moderator, member].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `person${index}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin'),($2,'moderator')", [administrator.identityId, moderator.identityId]);
});

test('only admins list users, with sign-ins, plans and staff roles, and can search (M-040)', async () => {
  const all: any = await users.list(administrator, {});
  assert.equal(all.total, 3);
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

test('an admin changes any account’s plan with a reason, and it is audited (M-040)', async () => {
  await assert.rejects(users.setPlan(moderator, member.accountId, { plan: 'Ultra', reason: 'Testing access' }), /admin role/);
  await assert.rejects(users.setPlan(administrator, member.accountId, { plan: 'Gold', reason: 'Testing access' }), /Choose a plan/);
  await assert.rejects(users.setPlan(administrator, member.accountId, { plan: 'Ultra' }), /Reason/);
  await assert.rejects(users.setPlan(administrator, randomUUID(), { plan: 'Ultra', reason: 'Testing access' }), /not found/);
  const changed: any = await users.setPlan(administrator, member.accountId, { plan: 'Ultra', reason: 'Staff test account' });
  assert.deepEqual(changed, { account: { id: member.accountId, plan: 'Ultra' }, changed: true });
  assert.equal(((await users.setPlan(administrator, member.accountId, { plan: 'Ultra', reason: 'Again' })) as any).changed, false);
  const audit = await sql.query("SELECT actor_id,metadata FROM audit_events WHERE action='admin.plan_changed' AND account_id=$1", [member.accountId]);
  assert.equal(audit.rows.length, 1);
  assert.equal((audit.rows[0] as any).actor_id, administrator.identityId);
  assert.deepEqual((audit.rows[0] as any).metadata, { from: 'Free', to: 'Ultra', reason: 'Staff test account', paid: false });
  // Staff roles stay out of reach of the running app: there is no grant method here.
  assert.equal(typeof (users as any).grantRole, 'undefined');
});
