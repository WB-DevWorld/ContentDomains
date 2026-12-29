import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { ContentValidationError, parseDisplayName } from '../content/content.policy.js';
import { holdHandle } from '../content/handle-holds.js';
import { record, reviewId, reviewText } from './admin.policy.js';

/**
 * Staff approvals (M-109, owner 14 December 2026).
 *
 * - A real member's plan: an admin asks with a reason; a second admin approves. When Matlao has
 *   only one admin, that admin confirms a second time instead.
 * - Curated accounts: an account manager's new account, plan change, rename or handle clear waits
 *   for an admin. An admin's own change applies at once and is logged.
 * - Admin > Curated accounts has a switch, "Staff can create curated accounts" (on by default).
 * - Admins and moderators rename an account or clear its handle directly, with a reason.
 */
export const PLANS = ['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra'] as const;
export const CURATED_DEFAULT_PLAN = 'Basic';
export type RequestKind = 'member_plan' | 'curated_create' | 'curated_plan' | 'rename' | 'clear_handle';

export async function staffRoles(client: SqlClient, account: ActingAccount): Promise<Set<string>> {
  const rows = await client.query<{ role: string }>('SELECT role FROM staff_roles WHERE identity_id=$1', [account.identityId]);
  return new Set(rows.rows.map(row => row.role));
}

export function planInput(value: unknown): string {
  if (typeof value !== 'string' || !(PLANS as readonly string[]).includes(value)) throw new BadRequestException('Choose a plan.');
  return value;
}

export async function audit(client: SqlClient, actor: string | null, accountId: string | null, action: string, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), actor, accountId, action, accountId, JSON.stringify(metadata)]);
}

async function notify(client: SqlClient, accountId: string, key: string, title: string, body: string) {
  await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'account',$4,$5) ON CONFLICT (event_key) DO NOTHING",
    [randomUUID(), accountId, key, title, body]);
}

/** commercial_settings key 'curated': { staffCanCreate }. Unset means on. */
export async function curatedSettings(client: SqlClient): Promise<{ staffCanCreate: boolean }> {
  const value = (await client.query<{ value: { staffCanCreate?: unknown } }>("SELECT value FROM commercial_settings WHERE key='curated'")).rows[0]?.value;
  return { staffCanCreate: value?.staffCanCreate !== false };
}

export async function openRequest(client: SqlClient, account: ActingAccount, kind: RequestKind, accountId: string | null, payload: Record<string, unknown>, reason: string) {
  const id = randomUUID();
  try {
    await client.query('INSERT INTO staff_requests(id,kind,account_id,payload,reason,requested_by) VALUES($1,$2,$3,$4::jsonb,$5,$6)',
      [id, kind, accountId, JSON.stringify(payload), reason, account.identityId]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if ((error as { code?: string })?.code === '23505' || /staff_requests_one_open|duplicate key/i.test(message)) {
      throw new ConflictException('A request like this is already waiting for this account. Cancel it first, or ask an admin to decide it.');
    }
    throw error;
  }
  await audit(client, account.identityId, accountId, 'staff_request.opened', { request: id, kind, ...payload, reason });
  return { request: { id, kind, status: 'pending' as const } };
}

/** Applies an approved (or an admin's own) change. Each re-reads the account it changes. */
export async function applyChange(client: SqlClient, actor: string, kind: RequestKind, accountId: string | null, payload: Record<string, unknown>, reason: string, extra: Record<string, unknown> = {}) {
  if (kind === 'curated_create') {
    const id = randomUUID();
    const displayName = String(payload.displayName);
    const plan = planInput(payload.plan);
    // The account manager who asked keeps working on it (managed_by).
    const manager = typeof payload.managedBy === 'string' ? payload.managedBy : actor;
    await client.query("INSERT INTO accounts(id,kind,display_name,plan,managed,managed_by,display_name_source) VALUES($1,'personal',$2,$3,true,$4,'staff')", [id, displayName, plan, manager]);
    await audit(client, actor, id, 'managed.account_created', { displayName, plan, reason, ...extra });
    return { accountId: id };
  }
  const found = (await client.query<{ plan: string; managed: boolean; display_name: string; handle: string | null }>(
    'SELECT plan,managed,display_name,handle FROM accounts WHERE id=$1 FOR UPDATE', [accountId])).rows[0];
  if (!found) throw new NotFoundException('Account not found.');
  if (kind === 'member_plan' || kind === 'curated_plan') {
    const plan = planInput(payload.plan);
    if (kind === 'curated_plan' && !found.managed) throw new NotFoundException('Curated account not found.');
    if (found.plan === plan) return { accountId, changed: false };
    // A request can wait for days. If the plan moved on meanwhile (the member may have paid for it),
    // the change that was asked for is no longer the change that would be made (M-196).
    if (typeof payload.from === 'string' && payload.from !== found.plan) {
      throw new ConflictException(`This was asked when the account was on ${payload.from}. It is on ${found.plan} now. Decline this request and ask again if the change is still wanted.`);
    }
    await client.query('UPDATE accounts SET plan=$2 WHERE id=$1', [accountId, plan]);
    await audit(client, actor, accountId, kind === 'member_plan' ? 'admin.plan_changed' : 'managed.plan_changed', { from: found.plan, to: plan, reason, paid: false, ...extra });
    // The staff reason is for staff, so the member is told what changed and where to ask.
    if (!found.managed) await notify(client, accountId!, `staff-plan:${accountId}:${Date.now()}`, 'Matlao changed your plan',
      `Your plan was ${found.plan} and is now ${plan}. If you did not expect this, write to us in Help > Contact Matlao.`);
    return { accountId, changed: true };
  }
  if (kind === 'rename') {
    const displayName = parseDisplayName(payload.displayName, { curated: found.managed });
    if (found.display_name === displayName) return { accountId, changed: false };
    await client.query("UPDATE accounts SET display_name=$2,display_name_source='staff' WHERE id=$1", [accountId, displayName]);
    await audit(client, actor, accountId, 'staff.account_renamed', { from: found.display_name, to: displayName, reason, ...extra });
    if (!found.managed) await notify(client, accountId!, `staff-rename:${accountId}:${Date.now()}`, 'Matlao changed your name',
      `Your name on Matlao is now “${displayName}”. Reason: ${reason}. You can choose another name in Edit profile.`);
    return { accountId, changed: true };
  }
  // clear_handle: held for nobody for 30 days, so an abusive or copied handle cannot come straight back.
  if (!found.handle) return { accountId, changed: false };
  await client.query('UPDATE accounts SET handle=NULL WHERE id=$1', [accountId]);
  await holdHandle(client, found.handle, { accountId: null, identityId: null }, 'cleared_by_staff');
  await audit(client, actor, accountId, 'staff.handle_cleared', { handle: found.handle, reason, ...extra });
  if (!found.managed) await notify(client, accountId!, `staff-clear-handle:${accountId}:${Date.now()}`, 'Matlao removed your @handle',
    `Your handle @${found.handle} was removed. Reason: ${reason}. You can choose a new one in Edit profile.`);
  return { accountId, changed: true };
}

type RequestRow = {
  id: string; kind: RequestKind; account_id: string | null; payload: Record<string, unknown> | string; reason: string; requested_by: string;
  requested_at: Date | string; status: string; decided_by: string | null; decided_at: Date | string | null; decision_note: string | null;
  account_name: string | null; account_plan: string | null; requester: string | null; decider: string | null;
};

@Injectable()
export class StaffRequestsService {
  constructor(private readonly db: DatabaseService) {}

  /** Admins see every request; other staff see their own. Pending first, then the latest 50 decided. */
  async list(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      const roles = await staffRoles(client, account);
      if (!roles.size) throw new ForbiddenException('An operator-assigned Matlao staff role is required.');
      const admin = roles.has('admin');
      const select = `SELECT r.*,a.display_name AS account_name,a.plan AS account_plan,q.display_name AS requester,d.display_name AS decider
        FROM staff_requests r LEFT JOIN accounts a ON a.id=r.account_id LEFT JOIN identities q ON q.id=r.requested_by LEFT JOIN identities d ON d.id=r.decided_by
        WHERE ($1::boolean OR r.requested_by=$2)`;
      const pending = await client.query<RequestRow>(`${select} AND r.status='pending' ORDER BY r.requested_at LIMIT 200`, [admin, account.identityId]);
      const decided = await client.query<RequestRow>(`${select} AND r.status<>'pending' ORDER BY r.decided_at DESC LIMIT 50`, [admin, account.identityId]);
      const admins = Number((await client.query<{ n: string }>("SELECT count(DISTINCT identity_id)::text AS n FROM staff_roles WHERE role='admin'")).rows[0]?.n ?? 0);
      return { canDecide: admin, onlyAdmin: admin && admins === 1, me: account.identityId, ...(await curatedSettings(client)),
        pending: pending.rows.map(view), decided: decided.rows.map(view) };
    });
  }

  async approve(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Request');
    const body = record(value);
    const note = body.note === undefined || body.note === '' ? null : reviewText(body.note, 'Note', 500);
    return this.db.transaction(async (client) => {
      const roles = await staffRoles(client, account);
      if (!roles.has('admin')) throw new ForbiddenException('Only an admin approves staff requests.');
      const row = (await client.query<RequestRow>('SELECT * FROM staff_requests WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!row) throw new NotFoundException('Request not found.');
      if (row.status !== 'pending') throw new ConflictException('This request was already decided.');
      if (row.requested_by === account.identityId) {
        // Two people decide a real member's plan. With one admin, they confirm it a second time.
        const admins = Number((await client.query<{ n: string }>("SELECT count(DISTINCT identity_id)::text AS n FROM staff_roles WHERE role='admin'")).rows[0]?.n ?? 0);
        if (admins > 1) throw new ForbiddenException('Another admin must approve your own request.');
        if (body.confirmAgain !== true) throw new BadRequestException('You are the only admin. Confirm this change a second time to approve it.');
      }
      const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) as Record<string, unknown> : row.payload;
      if (row.kind === 'curated_create') payload.managedBy = row.requested_by;
      const result = await applyChange(client, account.identityId, row.kind, row.account_id, payload, row.reason, { request: id, requestedBy: row.requested_by, approvedBy: account.identityId });
      await client.query("UPDATE staff_requests SET status='approved',decided_by=$2,decided_at=now(),decision_note=$3,account_id=coalesce(account_id,$4) WHERE id=$1",
        [id, account.identityId, note, result.accountId]);
      await audit(client, account.identityId, result.accountId, 'staff_request.approved', { request: id, kind: row.kind, note });
      return { request: { id, status: 'approved' as const }, accountId: result.accountId };
    });
  }

  async reject(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Request');
    const note = reviewText(record(value).note, 'Reason for declining', 500);
    return this.db.transaction(async (client) => {
      if (!(await staffRoles(client, account)).has('admin')) throw new ForbiddenException('Only an admin declines staff requests.');
      const row = (await client.query<{ status: string; account_id: string | null; kind: string }>('SELECT status,account_id,kind FROM staff_requests WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!row) throw new NotFoundException('Request not found.');
      if (row.status !== 'pending') throw new ConflictException('This request was already decided.');
      await client.query("UPDATE staff_requests SET status='rejected',decided_by=$2,decided_at=now(),decision_note=$3 WHERE id=$1", [id, account.identityId, note]);
      await audit(client, account.identityId, row.account_id, 'staff_request.rejected', { request: id, kind: row.kind, note });
      return { request: { id, status: 'rejected' as const } };
    });
  }

  /** The person who asked withdraws their own request. */
  async cancel(account: ActingAccount, idValue: unknown) {
    const id = reviewId(idValue, 'Request');
    return this.db.transaction(async (client) => {
      const row = (await client.query<{ status: string; requested_by: string; account_id: string | null; kind: string }>('SELECT status,requested_by,account_id,kind FROM staff_requests WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!row || row.requested_by !== account.identityId) throw new NotFoundException('Request not found.');
      if (row.status !== 'pending') throw new ConflictException('This request was already decided.');
      await client.query("UPDATE staff_requests SET status='cancelled',decided_by=$2,decided_at=now() WHERE id=$1", [id, account.identityId]);
      await audit(client, account.identityId, row.account_id, 'staff_request.cancelled', { request: id, kind: row.kind });
      return { request: { id, status: 'cancelled' as const } };
    });
  }

  async setCuratedSettings(account: ActingAccount, value: unknown) {
    const body = record(value);
    if (typeof body.staffCanCreate !== 'boolean') throw new BadRequestException('Say whether staff can create curated accounts.');
    return this.db.transaction(async (client) => {
      if (!(await staffRoles(client, account)).has('admin')) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
      const before = await curatedSettings(client);
      await client.query(`INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('curated',$1::jsonb,$2,now())
        ON CONFLICT (key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`, [JSON.stringify({ staffCanCreate: body.staffCanCreate }), account.identityId]);
      await audit(client, account.identityId, null, 'admin.curated_settings_changed', { before, after: { staffCanCreate: body.staffCanCreate } });
      return { staffCanCreate: body.staffCanCreate };
    });
  }

  /**
   * Rename an account. Admins and moderators rename any account at once; an account manager
   * asks to rename a curated account and an admin approves.
   */
  async rename(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Account');
    const body = record(value);
    const reason = reviewText(body.reason, 'Reason', 500);
    return this.db.transaction(async (client) => {
      const target = await this.target(client, id);
      let displayName: string;
      try { displayName = parseDisplayName(body.displayName, { curated: target.managed }); }
      catch (error) { if (error instanceof ContentValidationError) throw new BadRequestException(error.message); throw error; }
      return this.direct(client, account, target, 'rename', { displayName }, reason);
    });
  }

  async clearHandle(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Account');
    const reason = reviewText(record(value).reason, 'Reason', 500);
    return this.db.transaction(async (client) => {
      const target = await this.target(client, id);
      if (!target.handle) throw new BadRequestException('This account has no handle.');
      return this.direct(client, account, target, 'clear_handle', {}, reason);
    });
  }

  private async target(client: SqlClient, id: string) {
    const found = (await client.query<{ managed: boolean; handle: string | null; display_name: string }>('SELECT managed,handle,display_name FROM accounts WHERE id=$1', [id])).rows[0];
    if (!found) throw new NotFoundException('Account not found.');
    return { id, ...found };
  }

  private async direct(client: SqlClient, account: ActingAccount, target: { id: string; managed: boolean; display_name: string }, kind: 'rename' | 'clear_handle', payload: Record<string, unknown>, reason: string) {
    const roles = await staffRoles(client, account);
    if (roles.has('admin') || roles.has('moderator')) {
      const result = await applyChange(client, account.identityId, kind, target.id, payload, reason);
      return { applied: true, changed: result.changed };
    }
    if (roles.has('account_manager') && target.managed) return { applied: false, ...(await openRequest(client, account, kind, target.id, kind === 'rename' ? { ...payload, from: target.display_name } : payload, reason)) };
    throw new ForbiddenException('An operator-assigned Matlao admin or moderator role is required.');
  }
}

function view(row: RequestRow) {
  const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) as Record<string, unknown> : row.payload;
  const iso = (value: Date | string | null) => value ? new Date(value).toISOString() : null;
  return {
    id: row.id, kind: row.kind, status: row.status, reason: row.reason, requestedAt: iso(row.requested_at), requestedBy: row.requester ?? 'Staff member',
    requestedById: row.requested_by,
    account: row.account_id ? { id: row.account_id, displayName: row.account_name ?? 'Account', plan: row.account_plan } : null,
    change: { ...(typeof payload.plan === 'string' ? { plan: payload.plan } : {}), ...(typeof payload.from === 'string' ? { from: payload.from } : {}),
      ...(typeof payload.displayName === 'string' ? { displayName: payload.displayName } : {}) },
    decidedAt: iso(row.decided_at), decidedBy: row.decider, note: row.decision_note,
  };
}
