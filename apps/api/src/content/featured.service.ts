import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import { ContentService, POST_SELECT, type ActingAccount, type PostRow } from './content.service.js';
import { FeaturedSettingsError, featuredMonthStart, parseFeaturedSettings, planName, STAFF_FEATURE_LIMIT, storedFeaturedSettings, type FeaturedSettings } from './featured.policy.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuid(value: unknown, label: string) {
  if (typeof value !== 'string' || !UUID.test(value)) throw new BadRequestException(`${label} is not valid.`);
  return value.toLowerCase();
}
function country(value: unknown) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string' && /^[A-Za-z]{2}$/.test(value)) return value.toUpperCase();
  throw new BadRequestException('Country must be a two-letter code.');
}
const iso = (value: Date | string | null) => value === null ? null : new Date(value).toISOString();

type FeatureRow = { id: string; account_id: string; post_id: string; extra_post_id: string | null; source: 'staff' | 'member'; ends_at: Date | string };

/**
 * Featured members (M-050). Max and Ultra members activate a feature from a newly
 * published public post, within monthly and daily allowances that admins set. Staff can
 * also feature members. The rail rotates fairly: fewest counted appearances in the last
 * seven days first, then least recently shown.
 */
@Injectable()
export class FeaturedService {
  constructor(private readonly db: DatabaseService, private readonly content: ContentService) {}

  async settings(client: SqlClient = this.db): Promise<FeaturedSettings> {
    const row = (await client.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='featured'")).rows[0];
    return storedFeaturedSettings(row?.value);
  }

  // ---------- public rail ----------

  async list(query: Record<string, unknown>, viewerAccountId?: string) {
    const scope = country(query.country);
    // The viewer's selected place (a name from Explore or the feed filter) is preferred, not
    // required, so a quiet area still shows the wider rotation after its local members.
    const area = typeof query.area === 'string' ? query.area.trim().slice(0, 120).toLowerCase() : '';
    const placeId = typeof query.placeId === 'string' && UUID.test(query.placeId) ? query.placeId.toLowerCase() : null;
    const settings = await this.settings();
    const eligiblePlans = Object.entries(settings.monthly).filter(([, n]) => n > 0).map(([plan]) => plan);
    const rows = await this.db.query<FeatureRow & { seen: number; last_seen: Date | string | null; local: boolean }>(
      `SELECT f.id,f.account_id,f.post_id,f.extra_post_id,f.source,f.ends_at,
              (SELECT count(*) FROM featured_appearances x WHERE x.account_id=f.account_id AND x.kind='seen' AND x.at>now()-interval '7 days')::int AS seen,
              (SELECT max(x.at) FROM featured_appearances x WHERE x.account_id=f.account_id AND x.kind='seen') AS last_seen,
              (($5::text <> '' AND (lower(l.name)=$5 OR lower(coalesce(l.parent_name,''))=$5)) OR ($6::uuid IS NOT NULL AND l.id=$6)) AS local
       FROM featured_members f JOIN accounts a ON a.id=f.account_id JOIN posts p ON p.id=f.post_id JOIN places l ON l.id=p.place_id
       WHERE f.ended_at IS NULL AND f.starts_at<=now() AND f.ends_at>now()
         AND p.status='published' AND p.visibility='public'
         AND (f.source='staff' OR a.plan = ANY($3::text[]))
         AND ($1::text IS NULL OR (f.source='staff' AND (f.country_code IS NULL OR f.country_code=$1)) OR (f.source='member' AND l.country_code=$1))
         AND ($2::uuid IS NULL OR NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=f.account_id AND b.blocked_account_id=$2)
              OR (b.blocker_account_id=$2 AND b.blocked_account_id=f.account_id)))
       ORDER BY local DESC, seen ASC, last_seen ASC NULLS FIRST, f.starts_at ASC, f.id
       LIMIT $4`,
      [scope, viewerAccountId ?? null, eligiblePlans, settings.railSize, area, placeId],
    );
    const ids = rows.rows.flatMap(row => [row.post_id, ...(row.extra_post_id ? [row.extra_post_id] : [])]);
    const postRows = ids.length ? (await this.db.query<PostRow>(`${POST_SELECT} WHERE p.id=ANY($1::uuid[]) AND p.status='published' AND p.visibility='public'`, [ids])).rows : [];
    const posts = await this.content.projectPublicPosts(postRows, viewerAccountId);
    const byId = new Map(posts.map((post: { id: string }) => [post.id, post]));
    return { items: rows.rows.flatMap(row => {
      const main = byId.get(row.post_id) as { author?: { id: string; displayName: string } } | undefined;
      if (!main) return [];
      const extra = row.extra_post_id ? byId.get(row.extra_post_id) : undefined;
      return [{ id: row.id, source: row.source, member: { id: row.account_id, displayName: main.author?.displayName ?? '' }, endsAt: iso(row.ends_at), post: main, posts: extra ? [main, extra] : [main] }];
    }) };
  }

  /** Counts visible appearances or opens. Only signed-in viewers other than the member count. */
  async record(viewer: ActingAccount, value: unknown) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const kind = body.kind === 'open' ? 'open' : body.kind === 'seen' ? 'seen' : null;
    if (!kind) throw new BadRequestException('Kind must be seen or open.');
    if (!Array.isArray(body.ids) || body.ids.length > 20) throw new BadRequestException('Send up to 20 featured ids.');
    const ids = [...new Set(body.ids.map(id => uuid(id, 'Featured id')))];
    const settings = await this.settings();
    let counted = 0;
    await this.db.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['featured-viewer:' + viewer.accountId]);
      const open = await client.query<{ id: string; account_id: string }>(
        'SELECT id,account_id FROM featured_members WHERE id=ANY($1::uuid[]) AND ended_at IS NULL AND ends_at>now() AND account_id<>$2', [ids, viewer.accountId]);
      for (const row of open.rows) {
        const cap = kind === 'seen' ? settings.appearancesPerViewerPerDay : 20;
        const recent = Number((await client.query<{ n: string }>(
          "SELECT count(*)::text AS n FROM featured_appearances WHERE viewer_account_id=$1 AND account_id=$2 AND kind=$3 AND at>now()-interval '24 hours'",
          [viewer.accountId, row.account_id, kind])).rows[0]?.n ?? 0);
        if (recent >= cap) continue;
        await client.query('INSERT INTO featured_appearances(account_id,viewer_account_id,feature_id,kind) VALUES($1,$2,$3,$4)', [row.account_id, viewer.accountId, row.id, kind]);
        counted++;
      }
    });
    return { counted };
  }

  // ---------- members ----------

  private async allowance(client: SqlClient, accountId: string) {
    const settings = await this.settings(client);
    const account = (await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1', [accountId])).rows[0];
    const plan = planName(account?.plan ?? 'Free');
    // Months follow the billing anniversary once the member has a paid term (M-052);
    // otherwise they are UTC calendar months. Days are UTC days.
    const term = (await client.query<{ anchor_at: Date | string; anniversary_day: number; now: Date | string }>(
      "SELECT anchor_at,anniversary_day,now() AS now FROM account_subscriptions WHERE account_id=$1 AND status IN ('active','grace')", [accountId])).rows[0];
    const now = term ? new Date(term.now).getTime() : new Date((await client.query<{ now: Date | string }>('SELECT now() AS now')).rows[0]!.now).getTime();
    const monthStart = featuredMonthStart(now, term ? new Date(term.anchor_at).getTime() : null, term ? Number(term.anniversary_day) : null);
    const used = (await client.query<{ month: string; day: string }>(
      `SELECT count(*) FILTER (WHERE activated_at >= $2::timestamptz)::text AS month,
              count(*) FILTER (WHERE activated_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')::text AS day
       FROM featured_activations WHERE account_id=$1`, [accountId, new Date(monthStart).toISOString()])).rows[0];
    return { settings, plan, monthly: settings.monthly[plan], daily: settings.daily[plan], postsBehind: settings.postsBehind[plan],
      usedMonth: Number(used?.month ?? 0), usedToday: Number(used?.day ?? 0), monthStart };
  }

  async status(account: ActingAccount) {
    const a = await this.allowance(this.db, account.accountId);
    const feature = (await this.db.query<FeatureRow>(
      'SELECT id,account_id,post_id,extra_post_id,source,ends_at FROM featured_members WHERE account_id=$1 AND ended_at IS NULL AND ends_at>now()', [account.accountId])).rows[0];
    const eligible = a.monthly > 0 ? (await this.db.query<{ id: string; caption: string; published_at: Date | string }>(
      `SELECT p.id,p.caption,p.published_at FROM posts p
       WHERE p.account_id=$1 AND p.status='published' AND p.visibility='public' AND p.published_at > now() - make_interval(hours => $2::int)
         AND NOT EXISTS (SELECT 1 FROM featured_activations fa WHERE fa.post_id=p.id)
       ORDER BY p.published_at DESC LIMIT 5`, [account.accountId, a.settings.claimHours])).rows : [];
    let stats = null;
    if (feature) {
      const r = (await this.db.query<{ seen: string; viewers: string; opens: string }>(
        `SELECT count(*) FILTER (WHERE kind='seen')::text AS seen, count(DISTINCT viewer_account_id) FILTER (WHERE kind='seen')::text AS viewers,
                count(*) FILTER (WHERE kind='open')::text AS opens FROM featured_appearances WHERE feature_id=$1`, [feature.id])).rows[0];
      stats = { appearances: Number(r?.seen ?? 0), viewers: Number(r?.viewers ?? 0), opens: Number(r?.opens ?? 0) };
    }
    return {
      plan: a.plan, monthly: a.monthly, daily: a.daily, usedMonth: a.usedMonth, usedToday: a.usedToday, monthStartedAt: new Date(a.monthStart).toISOString(),
      remainingMonth: Math.max(0, a.monthly - a.usedMonth), remainingToday: Math.max(0, Math.min(a.daily - a.usedToday, a.monthly - a.usedMonth)),
      windowHours: a.settings.windowHours, claimHours: a.settings.claimHours, postsBehind: a.postsBehind,
      current: feature ? { id: feature.id, source: feature.source, endsAt: iso(feature.ends_at), postIds: [feature.post_id, ...(feature.extra_post_id ? [feature.extra_post_id] : [])], ...stats } : null,
      eligiblePosts: eligible.map(row => ({ id: row.id, caption: row.caption, publishedAt: iso(row.published_at) })),
    };
  }

  /**
   * Uses one activation on a newly published public post. If the member is already in the
   * rotation this extends the window from now and puts the new post first, which also uses
   * an activation; nothing is consumed automatically.
   */
  async activate(account: ActingAccount, value: unknown) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const postId = uuid(body.postId, 'Post');
    await this.db.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['featured-account:' + account.accountId]);
      const a = await this.allowance(client, account.accountId);
      if (a.monthly <= 0) throw new ForbiddenException('Featured members is part of the Max and Ultra plans.');
      const post = (await client.query<{ account_id: string; status: string; visibility: string; fresh: boolean }>(
        'SELECT account_id,status,visibility,(published_at > now() - make_interval(hours => $2::int)) AS fresh FROM posts WHERE id=$1', [postId, a.settings.claimHours])).rows[0];
      if (!post || post.account_id !== account.accountId) throw new NotFoundException('Post not found.');
      if (post.status !== 'published' || post.visibility !== 'public') throw new ConflictException('Only a published public post can be featured.');
      if (!post.fresh) throw new ConflictException(`A post can be featured only within ${a.settings.claimHours} hours of publishing.`);
      if ((await client.query('SELECT 1 FROM featured_activations WHERE post_id=$1', [postId])).rows.length) throw new ConflictException('This post has already been used for Featured members.');
      if (a.usedMonth >= a.monthly) throw new ConflictException(`You have used all ${a.monthly} featured activations this month.`);
      if (a.usedToday >= a.daily) throw new ConflictException(a.daily === 1 ? 'You can feature one post a day. Try again tomorrow.' : `You can feature ${a.daily} posts a day. Try again tomorrow.`);
      await client.query('UPDATE featured_members SET ended_at=ends_at WHERE ended_at IS NULL AND ends_at<=now()');
      const open = (await client.query<FeatureRow>('SELECT id,account_id,post_id,extra_post_id,source,ends_at FROM featured_members WHERE account_id=$1 AND ended_at IS NULL FOR UPDATE', [account.accountId])).rows[0];
      if (open?.source === 'staff') throw new ConflictException('The Matlao team is already featuring you. You can feature a post after that ends.');
      let featureId: string;
      if (open) {
        featureId = open.id;
        await client.query(
          `UPDATE featured_members SET post_id=$2, extra_post_id=$3, starts_at=now(), ends_at=now()+make_interval(hours => $4::int) WHERE id=$1`,
          [open.id, postId, a.postsBehind >= 2 ? open.post_id : null, a.settings.windowHours]);
      } else {
        featureId = randomUUID();
        await client.query(
          `INSERT INTO featured_members(id,account_id,post_id,source,ends_at,created_by) VALUES($1,$2,$3,'member',now()+make_interval(hours => $4::int),$5)`,
          [featureId, account.accountId, postId, a.settings.windowHours, account.identityId]);
      }
      await client.query('INSERT INTO featured_activations(id,account_id,post_id,feature_id,plan) VALUES($1,$2,$3,$4,$5)', [randomUUID(), account.accountId, postId, featureId, a.plan]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, open ? 'featured.extended' : 'featured.activated', featureId, JSON.stringify({ postId, plan: a.plan })]);
    });
    return this.status(account);
  }

  // ---------- staff ----------

  private async requireStaff(client: SqlClient, account: ActingAccount) {
    const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role IN ('admin','moderator')", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao review role is required.');
  }
  private async requireAdmin(client: SqlClient, account: ActingAccount) {
    const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
  }
  private async audit(client: SqlClient, actorId: string, accountId: string, action: string, resourceId: string | null, metadata: unknown) {
    await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)', [randomUUID(), actorId, accountId, action, resourceId, JSON.stringify(metadata)]);
  }

  async staffList(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const settings = await this.settings(client);
      const rows = await client.query<{ id: string; account_id: string; display_name: string; plan: string; source: string; post_id: string; caption: string; post_status: string; post_visibility: string;
        country_code: string | null; starts_at: Date | string; ends_at: Date | string; ended_at: Date | string | null; seen: string; opens: string }>(
        `SELECT f.id,f.account_id,a.display_name,a.plan,f.source,f.post_id,p.caption,p.status AS post_status,p.visibility AS post_visibility,f.country_code,f.starts_at,f.ends_at,f.ended_at,
                (SELECT count(*) FROM featured_appearances x WHERE x.feature_id=f.id AND x.kind='seen')::text AS seen,
                (SELECT count(*) FROM featured_appearances x WHERE x.feature_id=f.id AND x.kind='open')::text AS opens
         FROM featured_members f JOIN accounts a ON a.id=f.account_id JOIN posts p ON p.id=f.post_id
         WHERE f.ended_at IS NULL OR f.ended_at > now() - interval '30 days'
         ORDER BY (f.ended_at IS NULL AND f.ends_at>now()) DESC, f.ends_at DESC, f.id LIMIT 200`);
      return { limit: STAFF_FEATURE_LIMIT, settings, items: rows.rows.map((row) => {
        const open = row.ended_at === null && new Date(row.ends_at).getTime() > Date.now();
        return { id: row.id, source: row.source, member: { id: row.account_id, displayName: row.display_name, plan: row.plan },
          post: { id: row.post_id, caption: row.caption, showing: row.post_status === 'published' && row.post_visibility === 'public' },
          countryCode: row.country_code?.trim() ?? null, startsAt: iso(row.starts_at), endsAt: iso(row.ends_at), endedAt: iso(row.ended_at) ?? (open ? null : iso(row.ends_at)), open,
          appearances: Number(row.seen), opens: Number(row.opens) };
      }) };
    });
  }

  /** Staff feature a member's own published public post for 1 to 30 days. Plans do not matter. */
  async staffFeature(account: ActingAccount, value: unknown) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const postId = uuid(body.postId, 'Post');
    const days = Number(body.days);
    if (!Number.isInteger(days) || days < 1 || days > 30) throw new BadRequestException('Choose between 1 and 30 days.');
    const code = country(body.countryCode);
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      await client.query("SELECT pg_advisory_xact_lock(hashtext('featured_members'))");
      const post = (await client.query<{ account_id: string; status: string; visibility: string }>('SELECT account_id,status,visibility FROM posts WHERE id=$1', [postId])).rows[0];
      if (!post) throw new NotFoundException('Post not found.');
      if (post.status !== 'published' || post.visibility !== 'public') throw new ConflictException('Only a published public post can be featured.');
      await client.query('UPDATE featured_members SET ended_at=ends_at WHERE ended_at IS NULL AND ends_at<=now()');
      if ((await client.query('SELECT 1 FROM featured_members WHERE account_id=$1 AND ended_at IS NULL', [post.account_id])).rows.length) {
        throw new ConflictException('This member is already featured. End that feature first.');
      }
      const open = Number((await client.query<{ count: string }>("SELECT count(*)::text AS count FROM featured_members WHERE ended_at IS NULL AND source='staff'")).rows[0]?.count ?? 0);
      if (open >= STAFF_FEATURE_LIMIT) throw new ConflictException(`Staff can feature up to ${STAFF_FEATURE_LIMIT} members at once. End one first.`);
      const id = randomUUID();
      const row = (await client.query<{ ends_at: Date | string }>(
        `INSERT INTO featured_members(id,account_id,post_id,source,country_code,ends_at,created_by) VALUES($1,$2,$3,'staff',$4,now() + make_interval(days => $5::int),$6) RETURNING ends_at`,
        [id, post.account_id, postId, code, days, account.identityId])).rows[0]!;
      await this.audit(client, account.identityId, post.account_id, 'admin.member_featured', id, { postId, days, countryCode: code });
      await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'featured','You are featured',$4,$5) ON CONFLICT(event_key) DO NOTHING`,
        [randomUUID(), post.account_id, `featured:${id}`, 'Matlao picked your post for the featured members at the top of the feed.', postId]);
      return { feature: { id, memberId: post.account_id, postId, countryCode: code, endsAt: iso(row.ends_at) } };
    });
  }

  /** Staff end any feature now. Ending one that already ended changes nothing. */
  async staffEnd(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Feature');
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const row = (await client.query<{ account_id: string; ended_at: Date | string | null }>('SELECT account_id,ended_at FROM featured_members WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!row) throw new NotFoundException('Feature not found.');
      if (row.ended_at === null) {
        await client.query('UPDATE featured_members SET ended_at=LEAST(now(),ends_at) WHERE id=$1', [id]);
        await this.audit(client, account.identityId, row.account_id, 'admin.feature_ended', id, {});
      }
      return { feature: { id, ended: true } };
    });
  }

  /** Admins change the numbers. The previous value is kept in the audit record. */
  async updateSettings(account: ActingAccount, value: unknown) {
    return this.db.transaction(async (client) => {
      await this.requireAdmin(client, account);
      let settings: FeaturedSettings;
      try { settings = parseFeaturedSettings(value); }
      catch (error) { if (error instanceof FeaturedSettingsError) throw new BadRequestException(error.message); throw error; }
      const before = await this.settings(client);
      await client.query(
        `INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('featured',$1::jsonb,$2,now())
         ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=now()`,
        [JSON.stringify(settings), account.identityId]);
      await this.audit(client, account.identityId, account.accountId, 'admin.featured_settings', null, { before, after: settings });
      return { settings };
    });
  }
}
