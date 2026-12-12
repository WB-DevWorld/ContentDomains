import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { record, reviewId, reviewText } from './admin.policy.js';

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
      const items = rows.rows.slice(0, PAGE).map(row => ({
        id: row.id, kind: row.kind, displayName: row.display_name, handle: row.handle, plan: row.plan, curated: row.managed,
        createdAt: new Date(row.created_at).toISOString(), posts: Number(row.posts),
        people: (typeof row.people === 'string' ? JSON.parse(row.people) : row.people) as unknown[],
      }));
      const total = await client.query<{ n: number | string }>('SELECT count(*) AS n FROM accounts');
      return { items, total: Number(total.rows[0].n), nextOffset: rows.rows.length > PAGE ? offset + PAGE : null, plans: PLANS };
    });
  }

  async setPlan(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Account');
    const body = record(value);
    const plan = body.plan;
    if (typeof plan !== 'string' || !(PLANS as readonly string[]).includes(plan)) throw new BadRequestException('Choose a plan.');
    const reason = reviewText(body.reason, 'Reason', 500);
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      const found = await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1 FOR UPDATE', [id]);
      if (!found.rows[0]) throw new NotFoundException('Account not found.');
      const from = found.rows[0].plan;
      if (from !== plan) {
        await client.query('UPDATE accounts SET plan=$2 WHERE id=$1', [id, plan]);
        await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
          [randomUUID(), account.identityId, id, 'admin.plan_changed', id, JSON.stringify({ from, to: plan, reason, paid: false })]);
      }
      return { account: { id, plan }, changed: from !== plan };
    });
  }
}

async function requireAdmin(client: SqlClient, account: ActingAccount) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}
