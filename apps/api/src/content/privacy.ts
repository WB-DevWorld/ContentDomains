import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import type { SqlClient } from '../database.js';
import { refuseWhileHeld } from './deactivation.js';

/**
 * Privacy settings for collections, posts and library files (M-037, M-047).
 * Everyone (any plan), only me (Basic+), chosen people (Plus+), anyone with the link (Pro+).
 * The stored value for chosen people stays 'person'; the people are in share tables.
 */
export const PLAN_ORDER = ['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra'];
export const COLLECTION_PLAN: Record<string, string> = { public: 'Free', private: 'Basic', person: 'Plus', link: 'Pro' };
export const VISIBILITIES = ['public', 'private', 'person', 'link'] as const;
export type Visibility = typeof VISIBILITIES[number];
/** Agent choice, open to change: the most people one item can be shared with. */
export const MAX_SHARED_PEOPLE = 100;

export type SharedPerson = { id: string; displayName: string; handle: string | null };
export type PrivacyView = { visibility: string; sharedWith?: SharedPerson[]; linkKey?: string; follows?: 'collection' | 'post' };

export function newLinkToken() { return randomBytes(24).toString('base64url'); }
export function linkKey(value: unknown): string | null {
  return typeof value === 'string' && value.length >= 32 && value.length <= 64 ? value : null;
}

export function parseVisibility(value: unknown): Visibility {
  if (typeof value !== 'string' || !(VISIBILITIES as readonly string[]).includes(value)) {
    throw new BadRequestException('Choose everyone, only me, chosen people or anyone with the link.');
  }
  return value as Visibility;
}

export async function requirePlanFor(client: SqlClient, accountId: string, visibility: Visibility) {
  const plan = (await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1 FOR SHARE', [accountId])).rows[0]?.plan ?? 'Free';
  const needed = COLLECTION_PLAN[visibility];
  if (PLAN_ORDER.indexOf(plan) < PLAN_ORDER.indexOf(needed)) throw new ForbiddenException(`${needed} or above is required for this setting.`);
}

const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;

/**
 * The people to share with. Accepts sharedWithAccountIds (a list) or the older single
 * sharedWithAccountId. Returns null when neither was sent, so an existing list is kept.
 */
export function parseSharedIds(body: Record<string, unknown>): string[] | null {
  const raw = body.sharedWithAccountIds ?? (body.sharedWithAccountId === undefined ? undefined : [body.sharedWithAccountId]);
  if (raw === undefined) return null;
  if (!Array.isArray(raw)) throw new BadRequestException('Send the people as a list.');
  const ids = [...new Set(raw.map((value) => {
    if (typeof value !== 'string' || !UUID.test(value)) throw new BadRequestException('One of the chosen people was not recognised.');
    return value.toLowerCase();
  }))];
  if (ids.length > MAX_SHARED_PEOPLE) throw new BadRequestException(`Share with up to ${MAX_SHARED_PEOPLE} people.`);
  return ids;
}

/** Every chosen account must exist, must not be the owner and must not block or be blocked. */
export async function checkSharedPeople(client: SqlClient, ownerId: string, ids: string[]) {
  if (!ids.length) throw new BadRequestException('Add at least one person to share with.');
  if (ids.includes(ownerId)) throw new BadRequestException('Choose people other than yourself.');
  const found = await client.query<{ id: string }>('SELECT id FROM accounts WHERE id=ANY($1::uuid[])', [ids]);
  if (found.rows.length !== ids.length) throw new NotFoundException('One of the chosen accounts was not found.');
  const blocked = await client.query(
    `SELECT 1 FROM account_blocks WHERE (blocker_account_id=$1 AND blocked_account_id=ANY($2::uuid[]))
     OR (blocked_account_id=$1 AND blocker_account_id=ANY($2::uuid[])) LIMIT 1`, [ownerId, ids]);
  if (blocked.rows.length) throw new ForbiddenException('You cannot share with an account you have blocked or that has blocked you.');
}

type ShareTable = { table: 'collection_shares' | 'post_shares' | 'media_shares'; column: 'collection_id' | 'post_id' | 'asset_id' };
export const SHARES: Record<'collection' | 'post' | 'media', ShareTable> = {
  collection: { table: 'collection_shares', column: 'collection_id' },
  post: { table: 'post_shares', column: 'post_id' },
  media: { table: 'media_shares', column: 'asset_id' },
};

const SHARE_NOUN = { collection: 'a collection', post: 'a post', media: 'a file' } as const;

/**
 * Replaces who an item is shared with. People newly added are told once per item (M-086),
 * except for a post that is not published yet: they hear nothing until they could open it.
 */
export async function replaceShares(client: SqlClient, kind: keyof typeof SHARES, id: string, ids: string[], ownerId?: string) {
  const { table, column } = SHARES[kind];
  const before = new Set((await client.query<{ account_id: string }>(`SELECT account_id FROM ${table} WHERE ${column}=$1`, [id])).rows.map(row => row.account_id));
  // Only who is taken off: each of those is noted, so that a restored backup cannot let them back in (M-166).
  await client.query(`DELETE FROM ${table} WHERE ${column}=$1 AND account_id<>ALL($2::uuid[])`, [id, ids]);
  if (ids.length) await client.query(`INSERT INTO ${table}(${column},account_id) SELECT $1,unnest($2::uuid[]) ON CONFLICT DO NOTHING`, [id, ids]);
  const added = [...new Set(ids)].filter(person => !before.has(person) && person !== ownerId);
  if (!ownerId || !added.length) return;
  if (kind === 'post' && !(await client.query("SELECT 1 FROM posts WHERE id=$1 AND status='published'", [id])).rows.length) return;
  const name = (await client.query<{ display_name: string }>('SELECT display_name FROM accounts WHERE id=$1', [ownerId])).rows[0]?.display_name ?? 'Someone';
  for (const person of added) {
    await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'share',$4,$5,$6) ON CONFLICT(event_key) DO NOTHING`,
      [randomUUID(), person, `share:${kind}:${id}:${person}`, `${name} shared ${SHARE_NOUN[kind]} with you`, 'Only the people they chose can see it.', kind === 'post' ? id : null]);
  }
}

export async function sharedPeople(client: SqlClient, kind: keyof typeof SHARES, ids: string[]) {
  const { table, column } = SHARES[kind];
  const map = new Map<string, SharedPerson[]>();
  if (!ids.length) return map;
  const rows = await client.query<{ owner: string; id: string; display_name: string; handle: string | null }>(
    `SELECT s.${column} AS owner,a.id,a.display_name,a.handle FROM ${table} s JOIN accounts a ON a.id=s.account_id
     WHERE s.${column}=ANY($1::uuid[]) ORDER BY lower(a.display_name),a.id`, [ids]);
  for (const row of rows.rows) {
    const list = map.get(row.owner) ?? [];
    list.push({ id: row.id, displayName: row.display_name, handle: row.handle });
    map.set(row.owner, list);
  }
  return map;
}

export function privacyView(row: { visibility: string; link_token?: string | null; privacy_from?: string | null }, people: SharedPerson[] = []): PrivacyView {
  return {
    visibility: row.visibility,
    ...(row.visibility === 'person' ? { sharedWith: people } : {}),
    ...(row.visibility === 'link' && row.link_token ? { linkKey: row.link_token } : {}),
    ...(row.privacy_from === 'collection' || row.privacy_from === 'post' ? { follows: row.privacy_from } : {}),
  };
}

const ownerActiveSql = (row: string) => `NOT EXISTS(SELECT 1 FROM accounts gone WHERE gone.id=${row}.account_id AND gone.deactivated_at IS NOT NULL)`;

/**
 * SQL that is true when the viewer may see post `p`. `viewer` and `key` are SQL
 * expressions (usually $n parameters). A post that follows its collection also opens
 * with the collection's link. While its owner is deactivated only the owner sees it: public
 * posts were made private then, so this matters for posts shared by link or with chosen people.
 */
export function postSeenSql(viewer: string, key: string | null = null) {
  const link = key ? ` OR (p.visibility='link' AND ${key} IS NOT NULL AND (p.link_token=${key}
    OR (p.privacy_from='collection' AND EXISTS(SELECT 1 FROM collections pc WHERE pc.id=p.collection_id AND pc.link_token=${key}))))` : '';
  return `(p.visibility='public' OR p.account_id=${viewer}
    OR (((p.visibility='person' AND EXISTS(SELECT 1 FROM post_shares ps WHERE ps.post_id=p.id AND ps.account_id=${viewer}))${link})
      AND ${ownerActiveSql('p')}))`;
}

/** SQL that is true when library file `m` may show to the viewer inside a post or listing. */
export function assetSeenSql(viewer: string) {
  return `(m.visibility='public' OR m.privacy_from='post' OR m.account_id=${viewer}
    OR (m.visibility='person' AND EXISTS(SELECT 1 FROM media_shares ms WHERE ms.asset_id=m.id AND ms.account_id=${viewer})))`;
}

/**
 * SQL for the profile picture of account `a` as this viewer may see it, or null. A photo's own privacy
 * decides who can open it, so nobody is sent the address of a picture they would be refused.
 */
export function portraitSql(viewer: string) {
  return `(SELECT m.id FROM media_assets m WHERE m.id=a.portrait_asset_id AND m.account_id=a.id AND m.status='ready' AND ${assetSeenSql(viewer)})`;
}

/** Gives a library file its own privacy setting. Everything that changes one goes through here. */
export async function setMediaVisibility(client: SqlClient, ownerId: string, id: string, visibility: Visibility, options: { people?: string[] | null; newLink?: boolean } = {}) {
  if (visibility !== 'private') await refuseWhileHeld(client, ownerId);
  await requirePlanFor(client, ownerId, visibility);
  const current = (await client.query<{ link_token: string | null }>("SELECT link_token FROM media_assets WHERE id=$1 AND account_id=$2 AND status<>'deleted' FOR UPDATE", [id, ownerId])).rows[0];
  if (!current) throw new NotFoundException();
  const people = visibility === 'person' ? options.people ?? (await client.query<{ account_id: string }>('SELECT account_id FROM media_shares WHERE asset_id=$1', [id])).rows.map(row => row.account_id) : [];
  if (visibility === 'person') await checkSharedPeople(client, ownerId, people);
  const token = visibility === 'link' ? (current.link_token && !options.newLink ? current.link_token : newLinkToken()) : null;
  await client.query("UPDATE media_assets SET visibility=$3,shared_with_account_id=NULL,link_token=$4,privacy_from='own',updated_at=now() WHERE id=$1 AND account_id=$2", [id, ownerId, visibility, token]);
  await replaceShares(client, 'media', id, people, ownerId);
  const named = await sharedPeople(client, 'media', [id]);
  return privacyView({ visibility, link_token: token }, named.get(id));
}

export function collectionSeenSql(viewer: string, key: string) {
  return `(c.account_id=${viewer} OR ((c.visibility='public'
    OR (c.visibility='person' AND EXISTS(SELECT 1 FROM collection_shares cs WHERE cs.collection_id=c.id AND cs.account_id=${viewer}))
    OR (c.visibility='link' AND c.link_token=${key})) AND ${ownerActiveSql('c')}))`;
}
