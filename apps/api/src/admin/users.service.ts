import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { record, refuseOwnCase, refuseStaffAccount, reviewId, reviewText } from './admin.policy.js';
import { applyChange, openRequest, planInput } from './staff-requests.js';
import { hidePublic, restoreAccount } from '../content/account-data.js';
import { deactivationReady } from '../content/deactivation.js';

// Admin user management (M-040). Admins see every account with its sign-ins, plan
// and staff roles, and can change an account's plan. Staff roles stay read-only to
// the running app: they are granted by the protected operator command, so a stolen
// session can never make itself staff.
export const PLANS = ['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra'] as const;
const PAGE = 50;

type Row = {
  id: string; kind: string; display_name: string; handle: string | null; plan: string; managed: boolean; created_at: Date | string;
  posts: number | string; people: unknown;
};

@Injectable()
export class UsersService {
  constructor(private readonly db: DatabaseService) {}

  async list(account: ActingAccount, query: { q?: unknown; offset?: unknown }) {
    const q = typeof query.q === 'string' ? query.q.trim().slice(0, 80) : '';
    const offset = typeof query.offset === 'string' && /^\d{1,6}$/.test(query.offset) ? Number(query.offset) : 0;
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      const like = '%' + q.replace(/[\\%_]/g, m => '\\' + m) + '%';
      const rows = await client.query<Row>(
        `SELECT a.id,a.kind,a.display_name,a.handle,a.plan,a.managed,a.created_at,
           (SELECT count(*) FROM posts p WHERE p.account_id=a.id AND p.status NOT IN ('failed','removed','deleted')) AS posts,
           COALESCE((SELECT json_agg(json_build_object('id',i.id,'displayName',i.display_name,'email',i.email,'role',m.role,
              'staffRoles',COALESCE((SELECT json_agg(r.role ORDER BY r.role) FROM staff_roles r WHERE r.identity_id=i.id),'[]'::json))
              ORDER BY i.created_at)
            FROM account_memberships m JOIN identities i ON i.id=m.identity_id WHERE m.account_id=a.id),'[]'::json) AS people
         FROM accounts a
         WHERE $1='' OR a.display_name ILIKE $2 OR a.handle ILIKE $2
           OR EXISTS(SELECT 1 FROM account_memberships m JOIN identities i ON i.id=m.identity_id
                     WHERE m.account_id=a.id AND (i.display_name ILIKE $2 OR i.email ILIKE $2))
         ORDER BY a.created_at DESC, a.id LIMIT $3 OFFSET $4`,
        [q, like, PAGE + 1, offset]);
      const ready = await deactivationReady(client);
      const states = ready && rows.rows.length ? new Map((await client.query<{ id: string; deactivated_by: string | null; deactivation_reason: string | null; suspended: boolean }>(
        'SELECT id,deactivated_by,deactivation_reason,accesslobby_suspended_at IS NOT NULL AS suspended FROM accounts WHERE id = ANY($1::uuid[]) AND deactivated_at IS NOT NULL', [rows.rows.map(r => r.id)])).rows.map(r => [r.id, r])) : new Map();
      const items = rows.rows.slice(0, PAGE).map(row => ({
        deactivated: states.has(row.id) ? { by: states.get(row.id)!.deactivated_by, reason: states.get(row.id)!.deactivation_reason, suspendedInAccessLobby: states.get(row.id)!.suspended } : null,
        id: row.id, kind: row.kind, displayName: row.display_name, handle: row.handle, plan: row.plan, curated: row.managed,
        createdAt: new Date(row.created_at).toISOString(), posts: Number(row.posts),
        people: (typeof row.people === 'string' ? JSON.parse(row.people) : row.people) as unknown[],
      }));
      const total = await client.query<{ n: number | string }>('SELECT count(*) AS n FROM accounts');
      return { items, total: Number(total.rows[0].n), nextOffset: rows.rows.length > PAGE ? offset + PAGE : null, plans: PLANS };
    });
  }

  /**
   * M-109: an admin asks to change a real member's plan, with a reason; a second admin approves
   * it (Admin > Requests). A curated account's plan changes at once when an admin sets it.
   */
  async setPlan(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Account');
    const body = record(value);
    const plan = planInput(body.plan);
    const reason = reviewText(body.reason, 'Reason', 500);
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      const found = await client.query<{ plan: string; managed: boolean }>('SELECT plan,managed FROM accounts WHERE id=$1 FOR UPDATE', [id]);
      if (!found.rows[0]) throw new NotFoundException('Account not found.');
      const from = found.rows[0].plan;
      if (from === plan) return { account: { id, plan }, changed: false, pending: false };
      if (found.rows[0].managed) {
        await applyChange(client, account.identityId, 'curated_plan', id, { plan }, reason);
        return { account: { id, plan }, changed: true, pending: false };
      }
      const opened = await openRequest(client, account, 'member_plan', id, { plan, from }, reason);
      return { account: { id, plan: from }, changed: false, pending: true, ...opened };
    });
  }

  /**
   * Moderation deactivation (M-100, owner 13 December 2026): staff hide an account that broke
   * the community rules. The public sees that Matlao deactivated it and that it may be restored
   * after review. Only staff restore it, with a reason; an owner's own deactivation is theirs.
   */
  async setDeactivation(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Account');
    const body = record(value);
    if (typeof body.deactivate !== 'boolean') throw new BadRequestException('Say whether to deactivate or restore the account.');
    const reason = reviewText(body.reason, 'Reason', 500);
    return this.db.transaction(async (client) => {
      const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role IN ('admin','moderator')", [account.identityId]);
      if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao moderation role is required.');
      const found = (await client.query<{ deactivated_at: Date | null; deactivated_by: string | null; profile_status: string }>('SELECT deactivated_at,deactivated_by,profile_status FROM accounts WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!found) throw new NotFoundException('Account not found.');
      await refuseOwnCase(client, account.identityId, id);
      await refuseStaffAccount(client, account.identityId, id);
      if (body.deactivate) {
        if (found.deactivated_by === 'moderation') return { account: { id, deactivated: 'moderation' }, changed: false };
        await client.query(`UPDATE accounts SET deactivated_profile_status=CASE WHEN deactivated_at IS NULL THEN profile_status ELSE deactivated_profile_status END,
            deactivated_at=now(),deactivated_by='moderation',deactivation_reason=$2,profile_status='hidden' WHERE id=$1`, [id, reason]);
        const hidden = await hidePublic(client, id);
        await audit(client, account, id, 'admin.account_deactivated', { reason, postsHidden: hidden, wasOwnerDeactivated: found.deactivated_by === 'owner' });
        await notify(client, id, `account-moderation-deactivated:${id}:${Date.now()}`, 'Matlao deactivated your account',
          `Reason: ${reason}. Your account is hidden from everyone for breaking the community rules. You can still sign in and contact support to ask for a review.`);
        return { account: { id, deactivated: 'moderation' }, changed: true };
      }
      if (found.deactivated_by === 'accesslobby') throw new BadRequestException('AccessLobby suspended this person. Their account comes back when AccessLobby admits them again.');
      if (found.deactivated_by !== 'moderation') throw new BadRequestException('Only an account Matlao deactivated can be restored here. Owners reactivate their own.');
      const shown = await restoreAccount(client, id);
      await audit(client, account, id, 'admin.account_restored', { reason, postsShown: shown });
      // Still hidden for another reason: AccessLobby suspended the person, or an owner is closing the page (M-244).
      const left = (await client.query<{ by: string | null }>('SELECT deactivated_by AS by FROM accounts WHERE id=$1', [id])).rows[0]?.by ?? null;
      const held = left !== null;
      await notify(client, id, `account-restored:${id}:${Date.now()}`, held ? 'Matlao lifted its decision on your account' : 'Your account is restored',
        left === 'owner' ? `Reason: ${reason}. The page stays hidden because an owner is closing it.` : held ? `Reason: ${reason}. Your account shows again once AccessLobby lets you sign in.` : `Matlao reviewed your account and restored it. Reason: ${reason}.`);
      return { account: { id, deactivated: left }, changed: true };
    });
  }
}

async function audit(client: SqlClient, account: ActingAccount, id: string, action: string, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), account.identityId, id, action, id, JSON.stringify(metadata)]);
}
async function notify(client: SqlClient, accountId: string, key: string, title: string, body: string) {
  await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'account',$4,$5) ON CONFLICT (event_key) DO NOTHING", [randomUUID(), accountId, key, title, body]);
}

async function requireAdmin(client: SqlClient, account: ActingAccount) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}
