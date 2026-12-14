import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, NotFoundException, Param, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import { AuthService } from '../auth/auth.service.js';
import { DatabaseService } from '../database.js';
import { ContentValidationError } from './content.policy.js';

// Admin > Content domains (M-110). The content_domains table (migration 0031) holds which
// domains an admin has switched on. Studio offers, and the server accepts posts in, only a
// domain that is both switched on and ready. A domain is ready once Matlao has built its own
// style categories and rankings; today that is Hair alone, so only Hair can be switched on.

type Reader = { query<T = any>(statement: string, params?: unknown[]): Promise<{ rows: T[]; rowCount?: number | null }> };

/** Every reference domain, in the order staff and members see them. Names match apps/web domains.ts. */
export const CONTENT_DOMAINS: readonly { id: string; name: string }[] = [
  { id: 'hair', name: 'Hair' },
  { id: 'tailoring', name: 'Tailoring & fashion' },
  { id: 'nails', name: 'Nails' },
  { id: 'makeup', name: 'Makeup' },
  { id: 'event-styling', name: 'Event styling' },
  { id: 'cakes', name: 'Cakes & celebration desserts' },
  { id: 'photo-video', name: 'Photography & video' },
  { id: 'interior-styling', name: 'Interior styling' },
  { id: 'furniture', name: 'Furniture & joinery' },
  { id: 'architecture', name: 'Residential architecture' },
  { id: 'interior-finishes', name: 'Interior finishes' },
  { id: 'outdoor-fabrication', name: 'Gates, metalwork & compounds' },
  { id: 'gifts', name: 'Gifts & floristry' },
  { id: 'occasion-design', name: 'Occasion graphic design' },
  { id: 'brand-design', name: 'Brands, packaging & signage' },
  { id: 'catering', name: 'Food & catering' },
  { id: 'accessories', name: 'Beads, jewellery & footwear' },
  { id: 'commercial-spaces', name: 'Commercial spaces' },
  { id: 'experiences', name: 'Experiences & venues' },
  { id: 'technology', name: 'Technology & AV setups' },
];

/** Domains with their own style categories and rankings. Add a domain here only when both exist. */
export const READY_DOMAINS: ReadonlySet<string> = new Set(['hair']);

export const NOT_READY_MESSAGE = 'This domain isn’t ready yet. It needs its own style categories and rankings first.';
export const CLOSED_DOMAIN_MESSAGE = 'This content domain is not open for posts.';

/** The domains members can post in now: switched on and ready, in catalogue order. */
export async function openDomains(db: Reader): Promise<{ id: string; name: string }[]> {
  const active = new Set((await db.query<{ id: string }>('SELECT id FROM content_domains WHERE active')).rows.map(row => row.id));
  return CONTENT_DOMAINS.filter(domain => active.has(domain.id) && READY_DOMAINS.has(domain.id));
}

/** Refuses a post or draft in a domain that is switched off or not ready. */
export async function assertOpenDomain(db: Reader, domainId: string) {
  if (!READY_DOMAINS.has(domainId)) throw new ContentValidationError(CLOSED_DOMAIN_MESSAGE);
  const row = (await db.query<{ active: boolean }>('SELECT active FROM content_domains WHERE id=$1', [domainId])).rows[0];
  if (!row?.active) throw new ContentValidationError(CLOSED_DOMAIN_MESSAGE);
}

type Actor = { identityId: string; accountId: string };

@Injectable()
export class ContentDomainsService {
  constructor(private readonly db: DatabaseService) {}

  async open() {
    return { domains: await openDomains(this.db) };
  }

  async overview(actor: Actor) {
    const role = await this.db.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role IN ('admin','moderator')", [actor.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao review role is required.');
    return { domains: await this.rows(this.db) };
  }

  async update(actor: Actor, id: string, body: unknown) {
    const active = (body && typeof body === 'object' ? (body as { active?: unknown }).active : undefined);
    if (typeof active !== 'boolean') throw new BadRequestException('Choose on or off.');
    if (!CONTENT_DOMAINS.some(domain => domain.id === id)) throw new NotFoundException('That domain does not exist.');
    if (active && !READY_DOMAINS.has(id)) throw new BadRequestException(NOT_READY_MESSAGE);
    return this.db.transaction(async (client) => {
      const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role='admin'", [actor.identityId]);
      if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
      const before = (await client.query<{ active: boolean }>('SELECT active FROM content_domains WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!before) throw new NotFoundException('That domain does not exist.');
      if (before.active !== active) {
        if (!active) {
          const others = await client.query("SELECT 1 FROM content_domains WHERE active AND id<>$1 AND id = ANY($2::text[])", [id, [...READY_DOMAINS]]);
          if (!others.rows.length) throw new BadRequestException('Keep at least one domain on, or nobody can post.');
        }
        await client.query('UPDATE content_domains SET active=$2, changed_by=$3, changed_at=now() WHERE id=$1', [id, active, actor.identityId]);
        await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
          [randomUUID(), actor.identityId, actor.accountId, 'admin.content_domain', null, JSON.stringify({ domain: id, before: before.active, after: active })]);
      }
      return { domains: await this.rows(client) };
    });
  }

  private async rows(db: Reader) {
    const stored = new Map((await db.query<{ id: string; active: boolean; changed_at: Date | string | null; changed_by_name: string | null }>(
      `SELECT d.id, d.active, d.changed_at, i.display_name AS changed_by_name
       FROM content_domains d LEFT JOIN identities i ON i.id=d.changed_by`)).rows.map(row => [row.id, row]));
    const posts = new Map((await db.query<{ domain_id: string; count: string }>(
      "SELECT domain_id, count(*)::text AS count FROM posts WHERE status='published' GROUP BY domain_id")).rows.map(row => [row.domain_id, Number(row.count)]));
    return CONTENT_DOMAINS.map(domain => {
      const row = stored.get(domain.id);
      const changedAt = row?.changed_at ? new Date(row.changed_at).toISOString() : null;
      const ready = READY_DOMAINS.has(domain.id);
      return { id: domain.id, name: domain.name, active: !!row?.active, ready, open: !!row?.active && ready, posts: posts.get(domain.id) ?? 0, changedAt, changedBy: row?.changed_by_name ?? null };
    });
  }
}

@Controller()
export class ContentDomainsController {
  constructor(private readonly domains: ContentDomainsService, private readonly auth: AuthService) {}

  /** Public: the domains Studio may offer. */
  @Get('content-domains')
  open() { return this.domains.open(); }

  @Get('admin/content-domains')
  async overview(@Req() request: Request) { return this.domains.overview(await this.auth.requireFreshAccount(request)); }

  @Put('admin/content-domains/:id')
  async update(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.domains.update(await this.auth.assertRecentPassword(request), id, body);
  }
}
