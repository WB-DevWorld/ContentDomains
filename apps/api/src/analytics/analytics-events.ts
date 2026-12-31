import { knownRobot } from '../content/known-robots.js';
import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import { CountBudget } from '../content/install.service.js';
import { DailySalt } from '../commerce/commerce-events.js';

// Analytics events (M-125, migration 0074): Matlao's own record of what members and
// visitors do. The dictionary below is the only list of names; docs/analytics/EVENTS.md
// explains each one. Browsers may report only the views; everything else is recorded by
// the server where the action happens. Money never comes from here.

export const BROWSER_EVENTS = ['post_viewed', 'profile_viewed', 'profile_shared', 'offer_opened'] as const;
export const SERVER_EVENTS = ['search_performed'] as const;
export type BrowserEvent = typeof BROWSER_EVENTS[number];
export type EventName = BrowserEvent | typeof SERVER_EVENTS[number];
export const SURFACES = ['post', 'feed', 'explore', 'profile', 'search', 'share', 'saved', 'shop'] as const;
export type Surface = typeof SURFACES[number];
/** The same visitor, event and subject within 30 minutes counts once. */
export const DEDUP_MINUTES = 30;
/** One browser request carries up to 20 events and uses one unit of the hourly budget. */
export const BATCH_MAX = 20;
/** Raw rows are kept 5 years and 3 months for year-on-year comparison (owner, 21 December 2026, M-125). */
export const RETENTION_MONTHS = 63;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export type Visitor = { accountId: string | null; visitorHash: string | null };
export type BrowserInput = { name: BrowserEvent; subject: string; surface: Surface };

export function parseBrowserEvent(value: unknown): BrowserInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Send each event as an object.');
  const { name, subject, surface } = value as Record<string, unknown>;
  if (!(BROWSER_EVENTS as readonly string[]).includes(name as string)) throw new BadRequestException('Unknown event.');
  if (typeof subject !== 'string' || !UUID.test(subject)) throw new BadRequestException('Unknown subject.');
  const where = surface === undefined ? (name === 'post_viewed' || name === 'offer_opened' ? 'post' : 'profile') : surface;
  if (!(SURFACES as readonly string[]).includes(where as string)) throw new BadRequestException('Unknown surface.');
  return { name: name as BrowserEvent, subject: subject.toLowerCase(), surface: where as Surface };
}

/** Search words as stored: lower case, letters and digits only, at most 8 words and 80 characters. */
export function searchWords(value: string): string {
  return (value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8).join(' ').slice(0, 80);
}

export type SearchFacts = { words: string; area: string; domain: string; results: number; filtered: boolean };

@Injectable()
export class AnalyticsEvents {
  readonly budget: CountBudget;
  readonly salt: DailySalt;
  constructor(private readonly db: DatabaseService, options: { budget?: CountBudget; now?: () => number } = {}) {
    this.budget = options.budget ?? new CountBudget(300);
    this.salt = new DailySalt(options.now);
  }

  /** A signed-out robot is nobody: with neither value set, nothing about it is recorded. */
  visitor(accountId: string | null, address: string, userAgent: string): Visitor {
    return accountId ? { accountId, visitorHash: null } : { accountId: null, visitorHash: knownRobot(userAgent) ? null : this.salt.hash(address, userAgent) };
  }

  /**
   * A view reported by a browser. Counted only for a published public post or an existing
   * account, never for the owner's own view (their own share does count, M-202), and once per visitor and subject in 30
   * minutes. Never throws: measurement must not break a page.
   */
  async recordView(input: BrowserInput, visitor: Visitor, client: Pick<SqlClient, 'query'> = this.db): Promise<boolean> {
    if (!visitor.accountId && !visitor.visitorHash) return false;
    try {
      const owner = input.name === 'post_viewed' || input.name === 'offer_opened'
        ? (await client.query<{ owner: string }>("SELECT account_id AS owner FROM posts WHERE id=$1 AND status='published' AND visibility='public'", [input.subject])).rows[0]?.owner
        : (await client.query<{ owner: string }>("SELECT id AS owner FROM accounts WHERE id=$1 AND profile_status='visible'", [input.subject])).rows[0]?.owner;
      if (!owner || (owner === visitor.accountId && input.name !== 'profile_shared')) return false;
      const result = await client.query(
        `INSERT INTO analytics_events(id,name,source,account_id,visitor_hash,surface,subject_id,owner_account_id)
         SELECT $1::uuid,$2::text,'browser',$3::uuid,$4::text,$5::text,$6::uuid,$7::uuid
         WHERE NOT EXISTS (SELECT 1 FROM analytics_events e WHERE e.subject_id=$6::uuid AND e.name=$2::text
           AND e.created_at > now() - make_interval(mins => $8::int)
           AND (($3::uuid IS NOT NULL AND e.account_id=$3::uuid) OR ($3::uuid IS NULL AND e.visitor_hash=$4::text)))
         RETURNING id`,
        [randomUUID(), input.name, visitor.accountId, visitor.visitorHash, input.surface, input.subject, owner, DEDUP_MINUTES]);
      return result.rows.length > 0;
    } catch { return false; }
  }

  /** `{events:[…]}` from a browser, within the per-address hourly budget. Any malformed event refuses the batch. */
  async recordBrowser(value: unknown, visitor: Visitor, budgetKey: string): Promise<{ counted: number }> {
    const list = value && typeof value === 'object' && !Array.isArray(value) ? (value as { events?: unknown }).events : undefined;
    if (!Array.isArray(list) || list.length < 1 || list.length > BATCH_MAX) throw new BadRequestException(`Send 1 to ${BATCH_MAX} events.`);
    const inputs = list.map(parseBrowserEvent);
    if (!this.budget.allow(budgetKey)) return { counted: 0 };
    let counted = 0;
    for (const input of inputs) if (await this.recordView(input, visitor)) counted++;
    return { counted };
  }

  /**
   * A search from Explore (first page only, and only when words or a place were given).
   * The words are kept so staff can see what people look for and what finds nothing; they
   * are shown only when at least three different people searched them. Never throws.
   */
  async recordSearch(facts: SearchFacts, visitor: Visitor, client: Pick<SqlClient, 'query'> = this.db): Promise<boolean> {
    if (!visitor.accountId && !visitor.visitorHash) return false;
    const words = searchWords(facts.words);
    const area = facts.area.trim().slice(0, 80);
    if (!words && !area) return false;
    const props = { words, area, domain: facts.domain.slice(0, 40), results: Math.max(0, Math.min(1000, Math.floor(facts.results))), filtered: facts.filtered };
    try {
      await client.query(
        `INSERT INTO analytics_events(id,name,source,account_id,visitor_hash,surface,props) VALUES($1,'search_performed','server',$2,$3,'search',$4::jsonb)`,
        [randomUUID(), visitor.accountId, visitor.visitorHash, JSON.stringify(props)]);
      return true;
    } catch { return false; }
  }

  /** Deletes raw rows older than RETENTION_MONTHS, in small batches. Returns how many went. */
  prune(limit = 5000): Promise<number> { return pruneAnalytics(this.db, limit); }
}

/** The worker's hourly retention sweep (5 years 3 months, M-125). */
export async function pruneAnalytics(db: Pick<SqlClient, 'query'>, limit = 5000): Promise<number> {
  const result = await db.query(
    `DELETE FROM analytics_events WHERE id IN (SELECT id FROM analytics_events WHERE created_at < now() - make_interval(months => $1::int) LIMIT $2::int)`,
    [RETENTION_MONTHS, limit]);
    return result.rowCount ?? 0;
}
