import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Injectable, NotFoundException, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import { AuthService } from '../auth/auth.service.js';
import { DatabaseService } from '../database.js';
import { ContentValidationError } from './content.policy.js';

// Admin › Content domains (M-110). Staff add domains, name them and type each domain's style
// categories in the admin; nothing here needs code. A domain is ready when it has at least
// one style category and at least one published ranking (built in Keywords and rankings from
// that domain's keyword import). It is open for posts when it is ready and switched on.
// Studio offers, and the server accepts posts in, open domains only.

type Reader = { query<T = any>(statement: string, params?: unknown[]): Promise<{ rows: T[]; rowCount?: number | null }> };

export const CLOSED_DOMAIN_MESSAGE = 'This content domain is not open for posts.';
export const NOT_READY_MESSAGE = 'This domain isn’t ready yet. Add its style categories and publish a ranking for it first.';
const MAX_CATEGORIES = 30;

type DomainRow = { id: string; name: string; position: number; active: boolean; style_categories: string[]; ranked: boolean };

const DOMAIN_SQL = `SELECT d.id, d.name, d.position, d.active, d.style_categories,
    EXISTS(SELECT 1 FROM ranking_lists r WHERE r.domain_id=d.id AND r.status='published') AS ranked
  FROM content_domains d`;

/**
 * Hair is the launch domain: it was open before rankings were a rule, and its rankings are
 * built separately (M-034), so it needs only its style categories. Every other domain also
 * needs a published ranking.
 */
const LAUNCH_DOMAIN = 'hair';
const isReady = (row: DomainRow) => row.style_categories.length > 0 && (row.ranked || row.id === LAUNCH_DOMAIN);

/** The domains members can post in now, in staff order, with their style categories. */
export async function openDomains(db: Reader): Promise<{ id: string; name: string; styleCategories: string[] }[]> {
  const rows = (await db.query<DomainRow>(`${DOMAIN_SQL} WHERE d.active ORDER BY d.position, d.created_at, d.id`)).rows;
  return rows.filter(isReady).map(row => ({ id: row.id, name: row.name, styleCategories: row.style_categories }));
}

/**
 * Refuses a post in a domain that is switched off or not ready, and a style category that is
 * not on that domain's list.
 */
export async function assertOpenDomain(db: Reader, domainId: string, styleCategory?: string | null) {
  const row = (await db.query<DomainRow>(`${DOMAIN_SQL} WHERE d.id=$1`, [domainId])).rows[0];
  if (!row?.active || !isReady(row)) throw new ContentValidationError(CLOSED_DOMAIN_MESSAGE);
  if (styleCategory && !row.style_categories.includes(styleCategory)) throw new ContentValidationError('Choose a style category from the list.');
}

/** True when staff may prepare keywords and rankings in this domain (it exists). */
export async function domainExists(db: Reader, domainId: unknown): Promise<boolean> {
  if (typeof domainId !== 'string' || !/^[a-z][a-z-]{1,39}$/.test(domainId)) return false;
  return (await db.query('SELECT 1 FROM content_domains WHERE id=$1', [domainId])).rows.length > 0;
}

/** A readable name: letters, numbers, spaces and & , ' - only. */
export function parseDomainName(value: unknown): string {
  const name = typeof value === 'string' ? value.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  if (name.length < 2 || name.length > 60) throw new BadRequestException('Give the domain a name of 2 to 60 characters.');
  if (!/^[\p{L}\p{N}][\p{L}\p{N} &,'’\-]*$/u.test(name)) throw new BadRequestException('Use letters, numbers, spaces and & , \' - in the name.');
  return name;
}

/** Turns a name into a stable id, such as "Nails & lashes" → "nails-lashes". */
export function domainIdFromName(name: string): string {
  const id = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
  if (!/^[a-z][a-z-]{1,39}$/.test(id)) throw new BadRequestException('Give the domain a name that starts with a letter.');
  return id;
}

/** Style categories: 1 to 40 characters each, no repeats (ignoring case), at most 30. */
export function parseStyleCategories(value: unknown): string[] {
  if (!Array.isArray(value)) throw new BadRequestException('Send the style categories as a list.');
  const seen = new Set<string>();
  const list: string[] = [];
  for (const item of value) {
    const category = typeof item === 'string' ? item.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
    if (!category) continue;
    if (category.length > 40) throw new BadRequestException(`Keep each style category under 40 characters: “${category.slice(0, 40)}…”.`);
    const key = category.toLocaleLowerCase('en');
    if (seen.has(key)) continue;
    seen.add(key); list.push(category);
  }
  if (list.length > MAX_CATEGORIES) throw new BadRequestException(`Keep a domain to ${MAX_CATEGORIES} style categories or fewer.`);
  return list;
}

type Actor = { identityId: string; accountId: string };

@Injectable()
export class ContentDomainsService {
  constructor(private readonly db: DatabaseService) {}

  async open() {
    return { domains: await openDomains(this.db) };
  }

  async overview(actor: Actor) {
    await this.requireRole(this.db, actor, ['admin', 'moderator']);
    return { domains: await this.rows(this.db) };
  }

  async create(actor: Actor, body: unknown) {
    const input = (body && typeof body === 'object' ? body : {}) as { name?: unknown; styleCategories?: unknown };
    const name = parseDomainName(input.name);
    const id = domainIdFromName(name);
    const categories = input.styleCategories === undefined ? [] : parseStyleCategories(input.styleCategories);
    return this.db.transaction(async (client) => {
      await this.requireRole(client, actor, ['admin']);
      const clash = await client.query('SELECT 1 FROM content_domains WHERE id=$1 OR lower(name)=lower($2)', [id, name]);
      if (clash.rows.length) throw new ConflictException('A domain with this name already exists.');
      await client.query(`INSERT INTO content_domains(id,name,position,active,style_categories,created_by,created_at,changed_by,changed_at)
        VALUES($1,$2,(SELECT coalesce(max(position),0)+1 FROM content_domains),false,$3::text[],$4,now(),$4,now())`, [id, name, categories, actor.identityId]);
      await this.audit(client, actor, { domain: id, created: { name, styleCategories: categories } });
      return { domain: id, domains: await this.rows(client) };
    });
  }

  async update(actor: Actor, id: string, body: unknown) {
    const input = (body && typeof body === 'object' ? body : {}) as { active?: unknown; name?: unknown; styleCategories?: unknown };
    if (input.active !== undefined && typeof input.active !== 'boolean') throw new BadRequestException('Choose on or off.');
    const name = input.name === undefined ? undefined : parseDomainName(input.name);
    const categories = input.styleCategories === undefined ? undefined : parseStyleCategories(input.styleCategories);
    if (input.active === undefined && name === undefined && categories === undefined) throw new BadRequestException('Nothing to change.');
    return this.db.transaction(async (client) => {
      await this.requireRole(client, actor, ['admin']);
      const before = (await client.query<DomainRow>(`${DOMAIN_SQL} WHERE d.id=$1 FOR UPDATE OF d`, [id])).rows[0];
      if (!before) throw new NotFoundException('That domain does not exist.');
      const after: DomainRow = { ...before, ...(name !== undefined ? { name } : {}), ...(categories !== undefined ? { style_categories: categories } : {}), ...(input.active !== undefined ? { active: input.active as boolean } : {}) };
      if (name !== undefined && name.toLowerCase() !== before.name.toLowerCase()) {
        const clash = await client.query('SELECT 1 FROM content_domains WHERE id<>$1 AND lower(name)=lower($2)', [id, name]);
        if (clash.rows.length) throw new ConflictException('A domain with this name already exists.');
      }
      if (after.active && !isReady(after)) {
        throw new BadRequestException(before.active ? 'This domain is on. Keep at least one style category, or switch it off first.' : NOT_READY_MESSAGE);
      }
      const wasOpen = before.active && isReady(before);
      if (wasOpen && !after.active) {
        const others = (await client.query<DomainRow>(`${DOMAIN_SQL} WHERE d.active AND d.id<>$1`, [id])).rows.filter(isReady);
        if (!others.length) throw new BadRequestException('Keep at least one domain on, or nobody can post.');
      }
      const changed = after.name !== before.name || after.active !== before.active
        || after.style_categories.join('\u0000') !== before.style_categories.join('\u0000');
      if (changed) {
        await client.query('UPDATE content_domains SET name=$2, style_categories=$3::text[], active=$4, changed_by=$5, changed_at=now() WHERE id=$1',
          [id, after.name, after.style_categories, after.active, actor.identityId]);
        await this.audit(client, actor, {
          domain: id,
          before: { name: before.name, active: before.active, styleCategories: before.style_categories },
          after: { name: after.name, active: after.active, styleCategories: after.style_categories },
        });
      }
      return { domains: await this.rows(client) };
    });
  }

  private async requireRole(db: Reader, actor: Actor, roles: string[]) {
    const role = await db.query('SELECT role FROM staff_roles WHERE identity_id=$1 AND role = ANY($2::text[])', [actor.identityId, roles]);
    if (!role.rows.length) {
      throw new ForbiddenException(roles.length === 1 ? 'An operator-assigned Matlao admin role is required.' : 'An operator-assigned Matlao review role is required.');
    }
  }

  private async audit(db: Reader, actor: Actor, metadata: Record<string, unknown>) {
    await db.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
      [randomUUID(), actor.identityId, actor.accountId, 'admin.content_domain', null, JSON.stringify(metadata)]);
  }

  private async rows(db: Reader) {
    const rows = (await db.query<DomainRow & { changed_at: Date | string | null; changed_by_name: string | null; posts: string; keywords: string; rankings: string }>(
      `SELECT d.id, d.name, d.position, d.active, d.style_categories, d.changed_at, i.display_name AS changed_by_name,
         EXISTS(SELECT 1 FROM ranking_lists r WHERE r.domain_id=d.id AND r.status='published') AS ranked,
         (SELECT count(*) FROM posts p WHERE p.domain_id=d.id AND p.status='published')::text AS posts,
         (SELECT count(*) FROM keyword_batches k WHERE k.domain_id=d.id)::text AS keywords,
         (SELECT count(*) FROM ranking_lists r WHERE r.domain_id=d.id AND r.status='published')::text AS rankings
       FROM content_domains d LEFT JOIN identities i ON i.id=d.changed_by
       ORDER BY d.position, d.created_at, d.id`)).rows;
    return rows.map(row => {
      const ready = isReady(row);
      return {
        id: row.id, name: row.name, active: row.active, ready, open: row.active && ready,
        styleCategories: row.style_categories, keywordImports: Number(row.keywords), rankings: Number(row.rankings), posts: Number(row.posts),
        changedAt: row.changed_at ? new Date(row.changed_at).toISOString() : null, changedBy: row.changed_by_name ?? null,
      };
    });
  }
}

@Controller()
export class ContentDomainsController {
  constructor(private readonly domains: ContentDomainsService, private readonly auth: AuthService) {}

  /** Public: the domains Studio may offer, with their style categories. */
  @Get('content-domains')
  open() { return this.domains.open(); }

  @Get('admin/content-domains')
  async overview(@Req() request: Request) { return this.domains.overview(await this.auth.requireFreshAccount(request)); }

  @Post('admin/content-domains')
  async create(@Req() request: Request, @Body() body: unknown) {
    return this.domains.create(await this.auth.assertRecentPassword(request), body);
  }

  @Put('admin/content-domains/:id')
  async update(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.domains.update(await this.auth.assertRecentPassword(request), id, body);
  }
}
