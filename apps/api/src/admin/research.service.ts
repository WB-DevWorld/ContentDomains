import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { MAX_LIST_OFFSET, encodeOffsetCursor, parseOffsetCursor } from '../content/content.policy.js';
import { record } from './admin.policy.js';
import { assetSeenSql } from '../content/privacy.js';
import { pickRankingImages } from './ranking-images.js';

/**
 * Keyword research records and hairstyle rankings (M-022, M-034). Nothing here
 * creates a keyword metric or a ranking position: staff import what a named source
 * reported, and every ranking entry carries its evidence. Unknown metrics stay null.
 */
export const KEYWORD_SOURCES = ['search_trends', 'dataforseo'] as const;
type KeywordSource = typeof KEYWORD_SOURCES[number];
const AUDIENCES = ['female', 'male'] as const;
const MAX_IMPORT_ROWS = 2000;
const MAX_ENTRIES = 100;
const KEYWORD_PAGE = 100;
type Row = Record<string, unknown>;

const today = () => new Date().toISOString().slice(0, 10);
function plain(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f<>]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, max + 1) : '';
}
function day(value: unknown, label: string, required: boolean): string | null {
  if (value === undefined || value === null || value === '') {
    if (required) throw new BadRequestException(`Give the ${label} as a date (YYYY-MM-DD).`);
    return null;
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value + 'T00:00:00Z')) || new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value)
    throw new BadRequestException(`Give the ${label} as a date (YYYY-MM-DD).`);
  if (value < '2000-01-01' || value > today()) throw new BadRequestException(`The ${label} cannot be in the future or before 2000.`);
  return value;
}
function country(value: unknown): string {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!/^[A-Z]{2}$/.test(code)) throw new BadRequestException('Give the country as a two-letter code, such as GH or NG.');
  return code;
}
export function keywordKey(keyword: string): string {
  return keyword.normalize('NFKC').toLowerCase();
}
/** A metric exactly as the source reported it, or null when it was not reported. */
function metric(value: unknown, label: string, min: number, max: number, integer: boolean): number | null {
  if (value === undefined || value === null || value === '') return null;
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value.replace(/,/g, '')) : NaN;
  if (!Number.isFinite(number) || number < min || number > max || (integer && !Number.isInteger(number))) throw new Error(`${label} must be ${integer ? 'a whole number' : 'a number'} from ${min} to ${max}, or left empty.`);
  return number;
}

export function parseKeywordRow(raw: unknown, source: KeywordSource) {
  const row = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Row;
  const keyword = plain(row.keyword, 120);
  if (!keyword) throw new Error('Each row needs a keyword.');
  if (keyword.length > 120) throw new Error('Keywords can be up to 120 characters.');
  const volume = metric(row.monthlySearchVolume, 'Monthly search volume', 0, 2_000_000_000, true);
  const trend = metric(row.trendIndex, 'Trend index', 0, 100, true);
  const competition = metric(row.competition, 'Competition', 0, 1, false);
  const cpc = metric(row.cpcUsd, 'Cost per click', 0, 100_000, false);
  if (source === 'search_trends' && (volume !== null || competition !== null || cpc !== null))
    throw new Error('Search trends report interest from 0 to 100 only. Leave volume, competition and cost per click empty.');
  if (source === 'dataforseo' && trend !== null)
    throw new Error('DataForSEO rows carry volume, competition and cost per click, not a trend index.');
  return { keyword, key: keywordKey(keyword), volume, trend, competition: competition === null ? null : Math.round(competition * 1000) / 1000, cpc };
}

type RankingSource = { name: string; url?: string; retrievedOn: string; note?: string };
export function parseRankingSources(value: unknown): RankingSource[] {
  if (!Array.isArray(value) || value.length > 20) throw new BadRequestException('Send up to 20 sources.');
  return value.map((raw) => {
    const row = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Row;
    const name = plain(row.name, 160);
    if (name.length < 2 || name.length > 160) throw new BadRequestException('Name each source in 2 to 160 characters.');
    const url = plain(row.url, 500);
    if (url && (!/^https:\/\/[^\s]+$/u.test(url) || url.length > 500)) throw new BadRequestException('A source link must start with https://.');
    const note = plain(row.note, 300);
    if (note.length > 300) throw new BadRequestException('Keep each source note under 300 characters.');
    return { name, ...(url ? { url } : {}), retrievedOn: day(row.retrievedOn, 'date each source was read', true)!, ...(note ? { note } : {}) };
  });
}
export function parseRankingEntries(value: unknown) {
  if (!Array.isArray(value) || value.length > MAX_ENTRIES) throw new BadRequestException(`Send up to ${MAX_ENTRIES} entries, in ranking order.`);
  const seen = new Set<string>();
  return value.map((raw, index) => {
    const row = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Row;
    const styleName = plain(row.styleName, 120);
    const evidence = plain(row.evidence, 500);
    if (!styleName || styleName.length > 120) throw new BadRequestException(`Entry ${index + 1} needs a style name of up to 120 characters.`);
    if (evidence.length < 3 || evidence.length > 500) throw new BadRequestException(`Entry ${index + 1} needs evidence: say where its place comes from, in 3 to 500 characters.`);
    const key = keywordKey(styleName);
    if (seen.has(key)) throw new BadRequestException(`"${styleName}" is listed twice.`);
    seen.add(key);
    return { position: index + 1, styleName, evidence };
  });
}

type ListRow = { id: string; domain_id?: string; topic?: string; audience: string; country_code: string; year: number; method: string; status: string; sources: RankingSource[]; methodology: string;
  withdrawn_reason: string | null; version: number; updated_at: Date | string; published_at: Date | string | null; entries?: number; leaders?: string[] };
const iso = (value: Date | string | null) => value === null ? null : new Date(value).toISOString();

@Injectable()
export class ResearchService {
  constructor(private readonly db: DatabaseService) {}

  /** Imported keyword records, newest observation first, with the recent batches. */
  async keywords(account: ActingAccount, query: Row) {
    let offset: number;
    try { offset = parseOffsetCursor(query.cursor); } catch (error) { throw new BadRequestException((error as Error).message); }
    const countryCode = query.country === undefined || query.country === '' ? null : country(query.country);
    const source = query.source === undefined || query.source === '' ? null : query.source;
    if (source !== null && !KEYWORD_SOURCES.includes(source as KeywordSource)) throw new BadRequestException('Choose search_trends or dataforseo.');
    const text = plain(query.q, 120);
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const rows = await client.query<Row>(
        `SELECT r.id,r.keyword,r.source,r.monthly_search_volume,r.trend_index,r.competition,r.cpc_usd,b.id AS batch_id,b.source_detail,b.country_code,b.locality,b.language,b.domain_id,
                b.observed_on::text AS observed_on,b.period_start::text AS period_start,b.period_end::text AS period_end
           FROM keyword_records r JOIN keyword_batches b ON b.id=r.batch_id
          WHERE ($1::text IS NULL OR b.country_code=$1) AND ($2::text IS NULL OR r.source=$2) AND ($3::text='' OR r.keyword_key LIKE '%'||$3||'%')
          ORDER BY b.observed_on DESC,r.keyword_key,r.id LIMIT ${KEYWORD_PAGE + 1} OFFSET $4`,
        [countryCode, source, keywordKey(text).replace(/[\\%_]/g, (c) => '\\' + c), offset]);
      const more = rows.rows.length > KEYWORD_PAGE && offset + KEYWORD_PAGE <= MAX_LIST_OFFSET;
      const items = rows.rows.slice(0, KEYWORD_PAGE).map((row) => ({
        id: row.id, keyword: row.keyword, source: row.source, sourceDetail: row.source_detail, batchId: row.batch_id,
        countryCode: row.country_code, locality: row.locality, language: row.language, domain: row.domain_id,
        observedOn: row.observed_on, periodStart: row.period_start, periodEnd: row.period_end,
        monthlySearchVolume: row.monthly_search_volume, trendIndex: row.trend_index,
        competition: row.competition === null ? null : Number(row.competition), cpcUsd: row.cpc_usd === null ? null : Number(row.cpc_usd),
      }));
      const batches = offset ? undefined : (await client.query<Row>(
        `SELECT id,source,source_detail,country_code,locality,language,observed_on::text AS observed_on,row_count,created_at FROM keyword_batches ORDER BY created_at DESC,id DESC LIMIT 20`)).rows
        .map((row) => ({ id: row.id, source: row.source, sourceDetail: row.source_detail, countryCode: row.country_code, locality: row.locality, language: row.language,
          observedOn: row.observed_on, rows: Number(row.row_count), importedAt: iso(row.created_at as Date) }));
      return { items, nextCursor: more ? encodeOffsetCursor(offset + KEYWORD_PAGE) : null, ...(batches ? { batches } : {}) };
    });
  }

  /** Keywords the AI writer drew from published posts, by country. No metrics: none were measured. */
  async writerKeywords(account: ActingAccount, query: Row) {
    const countryCode = query.country === undefined || query.country === '' ? null : country(query.country);
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const rows = await client.query<Row>(
        `SELECT min(k) AS keyword,pl.country_code,count(DISTINCT p.id)::int AS posts,max(p.published_at) AS last_published
           FROM posts p JOIN places pl ON pl.id=p.place_id CROSS JOIN LATERAL unnest(p.article_keywords) AS k
          WHERE p.status='published' AND p.visibility='public' AND ($1::text IS NULL OR pl.country_code=$1)
          GROUP BY lower(k),pl.country_code ORDER BY posts DESC,lower(k) LIMIT 200`, [countryCode]);
      return { source: 'ai_writer', items: rows.rows.map((row) => ({ keyword: row.keyword, countryCode: row.country_code, posts: Number(row.posts), lastPublishedAt: iso(row.last_published as Date) })) };
    });
  }

  /** One import of rows exported from a named source. Bad rows are reported, never guessed. */
  async importKeywords(account: ActingAccount, value: unknown) {
    const body = record(value);
    const source = body.source as KeywordSource;
    if (!KEYWORD_SOURCES.includes(source)) throw new BadRequestException('Choose the source: search_trends or dataforseo.');
    const sourceDetail = plain(body.sourceDetail, 500);
    if (sourceDetail.length < 3 || sourceDetail.length > 500) throw new BadRequestException('Describe where the rows came from (tool, report, settings), in 3 to 500 characters.');
    const countryCode = country(body.countryCode);
    const language = typeof body.language === 'string' ? body.language.trim() : '';
    if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(language)) throw new BadRequestException('Give the language as a code, such as en or fr.');
    const locality = plain(body.locality, 160) || null;
    if (locality && locality.length > 160) throw new BadRequestException('Keep the locality under 160 characters.');
    const domain = body.domain === undefined ? 'hair' : body.domain;
    if (domain !== 'hair') throw new BadRequestException('Only the Hair domain is open.');
    const observedOn = day(body.observedOn, 'date the data was read', true)!;
    const periodStart = day(body.periodStart, 'period start', false);
    const periodEnd = day(body.periodEnd, 'period end', false);
    if (periodStart && periodEnd && periodEnd < periodStart) throw new BadRequestException('The period ends before it starts.');
    const rows = body.rows;
    if (!Array.isArray(rows) || !rows.length || rows.length > MAX_IMPORT_ROWS) throw new BadRequestException(`Send between 1 and ${MAX_IMPORT_ROWS} rows.`);
    const parsed: ReturnType<typeof parseKeywordRow>[] = [];
    const skipped: { row: number; keyword?: string; error: string }[] = [];
    const seen = new Set<string>();
    rows.forEach((raw, index) => {
      try {
        const row = parseKeywordRow(raw, source);
        if (seen.has(row.key)) { skipped.push({ row: index + 1, keyword: row.keyword, error: 'Repeated in this import.' }); return; }
        seen.add(row.key); parsed.push(row);
      } catch (error) { skipped.push({ row: index + 1, error: (error as Error).message }); }
    });
    if (!parsed.length) throw new BadRequestException({ message: 'No row could be imported.', skipped: skipped.slice(0, 50) });
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const batchId = randomUUID();
      await client.query(`INSERT INTO keyword_batches(id,source,source_detail,domain_id,country_code,locality,language,observed_on,period_start,period_end,row_count,recorded_by)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [batchId, source, sourceDetail, domain, countryCode, locality, language, observedOn, periodStart, periodEnd, parsed.length, account.identityId]);
      for (let start = 0; start < parsed.length; start += 500) {
        const chunk = parsed.slice(start, start + 500);
        const params: unknown[] = [batchId, source];
        const values = chunk.map((row) => {
          params.push(row.keyword, row.key, row.volume, row.trend, row.competition, row.cpc);
          const n = params.length;
          return `(gen_random_uuid(),$1,$${n - 5},$${n - 4},$2,$${n - 3}::int,$${n - 2}::smallint,$${n - 1}::numeric,$${n}::numeric)`;
        });
        await client.query(`INSERT INTO keyword_records(id,batch_id,keyword,keyword_key,source,monthly_search_volume,trend_index,competition,cpc_usd) VALUES ${values.join(',')}`, params);
      }
      await this.audit(client, account, 'research.keywords_imported', batchId, { source, countryCode, rows: parsed.length, skipped: skipped.length });
      return { batchId, imported: parsed.length, skipped };
    });
  }

  /** Removes a mistaken import and its rows. */
  async deleteBatch(account: ActingAccount, id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('That import was not found.');
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const removed = await client.query<{ row_count: number; source: string }>('DELETE FROM keyword_batches WHERE id=$1 RETURNING row_count,source', [id]);
      if (!removed.rows.length) throw new NotFoundException('That import was not found.');
      await this.audit(client, account, 'research.keywords_removed', id, { rows: Number(removed.rows[0].row_count), source: removed.rows[0].source });
      return { removed: Number(removed.rows[0].row_count) };
    });
  }

  async rankings(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      const admin = await this.requireStaff(client, account);
      const rows = await client.query<ListRow>(`SELECT l.*,(SELECT count(*)::int FROM ranking_entries e WHERE e.list_id=l.id) AS entries FROM ranking_lists l ORDER BY l.country_code,l.year DESC,l.audience,l.method LIMIT 500`);
      return { canPublish: admin, items: rows.rows.map((row) => this.listView(row)) };
    });
  }

  async ranking(account: ActingAccount, id: string) {
    return this.db.transaction(async (client) => {
      const admin = await this.requireStaff(client, account);
      return { canPublish: admin, list: await this.loadList(client, id) };
    });
  }

  /** Starts an empty draft for one country, year and audience from external sources. */
  async createRanking(account: ActingAccount, value: unknown) {
    const body = record(value);
    const audience = body.audience as typeof AUDIENCES[number];
    if (!AUDIENCES.includes(audience)) throw new BadRequestException('Choose female or male.');
    const countryCode = country(body.countryCode);
    const year = Number(body.year);
    if (!Number.isInteger(year) || year < 2020 || year > new Date().getUTCFullYear()) throw new BadRequestException(`Choose a year from 2020 to ${new Date().getUTCFullYear()}.`);
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const created = await client.query<{ id: string }>(`INSERT INTO ranking_lists(audience,country_code,year,method,created_by,updated_by) VALUES($1,$2,$3,'external',$4,$4)
        ON CONFLICT (domain_id,topic,audience,country_code,year,method) DO NOTHING RETURNING id`, [audience, countryCode, year, account.identityId]);
      if (!created.rows.length) throw new ConflictException('That ranking already exists. Open it from the list.');
      await this.audit(client, account, 'research.ranking_created', created.rows[0].id, { audience, countryCode, year });
      return { list: await this.loadList(client, created.rows[0].id) };
    });
  }

  /** Saves sources, method and entries. A published list must be withdrawn first. */
  async updateRanking(account: ActingAccount, id: string, value: unknown) {
    const body = record(value);
    const version = Number(body.version);
    const sources = parseRankingSources(body.sources ?? []);
    const methodology = plain(body.methodology, 2000);
    if (methodology.length > 2000) throw new BadRequestException('Keep the method under 2000 characters.');
    const entries = parseRankingEntries(body.entries ?? []);
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const list = await this.lockList(client, id, version);
      if (list.method !== 'external') throw new ConflictException('This ranking is computed from Matlao activity and cannot be edited.');
      if (list.status === 'published') throw new ConflictException('Withdraw this ranking before changing it.');
      await client.query('DELETE FROM ranking_entries WHERE list_id=$1', [id]);
      for (const entry of entries) await client.query('INSERT INTO ranking_entries(list_id,position,style_name,evidence) VALUES($1,$2,$3,$4)', [id, entry.position, entry.styleName, entry.evidence]);
      await client.query(`UPDATE ranking_lists SET sources=$2::jsonb,methodology=$3,status='draft',withdrawn_reason=NULL,version=version+1,updated_by=$4,updated_at=now() WHERE id=$1`,
        [id, JSON.stringify(sources), methodology, account.identityId]);
      await this.audit(client, account, 'research.ranking_saved', id, { entries: entries.length, sources: sources.length, version: version + 1 });
      return { list: await this.loadList(client, id) };
    });
  }

  /** Admins publish a list only when it names its sources and method and every entry has evidence. */
  async publishRanking(account: ActingAccount, id: string, value: unknown) {
    const version = Number(record(value).version);
    return this.db.transaction(async (client) => {
      await this.requireAdmin(client, account);
      const list = await this.lockList(client, id, version);
      if (list.status === 'published') throw new ConflictException('This ranking is already published.');
      const count = Number((await client.query<{ n: number }>('SELECT count(*)::int AS n FROM ranking_entries WHERE list_id=$1', [id])).rows[0].n);
      const problems = [
        !list.sources.length && 'name at least one source',
        list.methodology.length < 20 && 'explain the method in at least 20 characters',
        !count && 'add at least one entry',
      ].filter(Boolean);
      if (problems.length) throw new BadRequestException(`Before publishing, ${problems.join(', ')}.`);
      await client.query(`UPDATE ranking_lists SET status='published',published_at=now(),version=version+1,updated_by=$2,updated_at=now() WHERE id=$1`, [id, account.identityId]);
      await this.audit(client, account, 'research.ranking_published', id, { entries: count, version: version + 1 });
      return { list: await this.loadList(client, id) };
    });
  }

  async withdrawRanking(account: ActingAccount, id: string, value: unknown) {
    const body = record(value);
    const version = Number(body.version);
    const reason = plain(body.reason, 500);
    if (reason.length < 3 || reason.length > 500) throw new BadRequestException('Give a reason in 3 to 500 characters.');
    return this.db.transaction(async (client) => {
      await this.requireAdmin(client, account);
      const list = await this.lockList(client, id, version);
      if (list.status !== 'published') throw new ConflictException('Only a published ranking can be withdrawn.');
      await client.query(`UPDATE ranking_lists SET status='withdrawn',withdrawn_reason=$2,version=version+1,updated_by=$3,updated_at=now() WHERE id=$1`, [id, reason, account.identityId]);
      await this.audit(client, account, 'research.ranking_withdrawn', id, { reason, version: version + 1 });
      return { list: await this.loadList(client, id) };
    });
  }

  /** Published rankings only, for anyone. */
  async publicRankings(query: Row) {
    const countryCode = query.country === undefined || query.country === '' ? null : country(query.country);
    const year = query.year === undefined || query.year === '' ? null : Number(query.year);
    if (year !== null && (!Number.isInteger(year) || year < 2020 || year > 2100)) throw new BadRequestException('Choose a year from 2020.');
    const audience = query.audience === undefined || query.audience === '' ? null : query.audience;
    if (audience !== null && !['female', 'male', 'everyone'].includes(audience as string)) throw new BadRequestException('Choose female, male or everyone.');
    const rows = await this.db.query<ListRow>(`SELECT l.*,(SELECT count(*)::int FROM ranking_entries e WHERE e.list_id=l.id) AS entries,
        ARRAY(SELECT e.style_name FROM ranking_entries e WHERE e.list_id=l.id ORDER BY e.position LIMIT 3) AS leaders FROM ranking_lists l
      WHERE l.status='published' AND ($1::text IS NULL OR l.country_code=$1) AND ($2::int IS NULL OR l.year=$2) AND ($3::text IS NULL OR l.audience=$3)
      ORDER BY l.year DESC,l.country_code,l.topic,l.audience,l.method LIMIT 500`, [countryCode, year, audience]);
    const items = rows.rows.map((row) => this.publicView(row));
    // M-111: `open` brings one list's full detail in the same answer, so the Rankings page
    // shows its first list after one request instead of two in a row. `first` is the first
    // list returned; an id must be one of the returned lists. Anything else opens nothing.
    const openValue = typeof query.open === 'string' ? query.open : '';
    const target = openValue === 'first' ? rows.rows[0] : rows.rows.find((row) => row.id === openValue);
    if (!openValue) return { items };
    return { items, opened: target ? (await this.publicRanking(target.id)).list : null };
  }

  /**
   * Countries that have a published ranking, for the Rankings country picker and the
   * all-countries overview. One row per country with its list count, years and the
   * latest list's top three, so the page never has to load every ranking at once.
   * `suggested` is the visitor's edge country (trusted Cloudflare only) when it has one.
   */
  async publicRankingCountries(edgeCountry: string | null = null) {
    const rows = await this.db.query<{ country_code: string; lists: number; years: number[]; id: string; topic: string; audience: string; year: number; leaders: string[] }>(
      `SELECT c.country_code, c.lists, c.years, top.id, top.topic, top.audience, top.year,
              ARRAY(SELECT e.style_name FROM ranking_entries e WHERE e.list_id=top.id ORDER BY e.position LIMIT 3) AS leaders
       FROM (SELECT country_code, count(*)::int AS lists, array_agg(DISTINCT year ORDER BY year DESC) AS years
             FROM ranking_lists WHERE status='published' GROUP BY country_code) c
       JOIN LATERAL (SELECT l.id, l.topic, l.audience, l.year FROM ranking_lists l WHERE l.status='published' AND l.country_code=c.country_code
                     ORDER BY l.year DESC, l.published_at DESC NULLS LAST, l.audience, l.topic LIMIT 1) top ON true
       ORDER BY c.country_code`);
    const countries = rows.rows.map((row) => ({ countryCode: row.country_code, lists: Number(row.lists), years: (row.years ?? []).map(Number),
      latest: { id: row.id, topic: row.topic, audience: row.audience, year: Number(row.year), leaders: row.leaders ?? [] } }));
    const suggested = edgeCountry && countries.some((item) => item.countryCode === edgeCountry) ? edgeCountry : null;
    return { countries, suggested };
  }

  async publicRanking(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('That ranking was not found.');
    const rows = await this.db.query<ListRow>(`SELECT * FROM ranking_lists WHERE id=$1 AND status='published'`, [id]);
    if (!rows.rows.length) throw new NotFoundException('That ranking was not found.');
    const entries = await this.db.query<{ position: number; style_name: string; evidence: string }>('SELECT position,style_name,evidence FROM ranking_entries WHERE list_id=$1 ORDER BY position', [id]);
    const pictures = await this.entryPictures(rows.rows[0].domain_id ?? 'hair', entries.rows.map((entry) => entry.style_name));
    return { list: { ...this.publicView(rows.rows[0]), methodology: rows.rows[0].methodology, sources: rows.rows[0].sources,
      entries: entries.rows.map((entry, index) => ({ position: Number(entry.position), styleName: entry.style_name, evidence: entry.evidence,
        postCount: pictures[index].postCount, ...(pictures[index].image ? { image: pictures[index].image } : {}) })) } };
  }

  /**
   * A picture and a post count for each entry, borrowed from public published posts in
   * the list's domain that name the style (M-096, rules in ranking-images.ts). Only
   * public images of public posts are considered, the same rule album covers use.
   */
  private async entryPictures(domainId: string, styleNames: string[]) {
    if (!styleNames.length) return [];
    const posts = await this.db.query<{ id: string; caption: string; hashtags: string[] | null; published_at: Date | string | null; likes: number;
      asset_id: string | null; width: number | null; height: number | null; has_small: boolean | null; small_width: number | null; small_height: number | null }>(
      `SELECT p.id, p.caption, p.hashtags, p.published_at,
              (SELECT count(*)::int FROM post_likes pl WHERE pl.post_id=p.id) AS likes,
              cover.asset_id, cover.width, cover.height, cover.has_small, cover.small_width, cover.small_height
       FROM posts p
       LEFT JOIN LATERAL (
         SELECT m.id AS asset_id, m.width, m.height, m.small_key IS NOT NULL AS has_small, m.small_width, m.small_height
         FROM post_media pm JOIN media_assets m ON m.id=pm.asset_id AND m.kind='image' AND m.status='ready' AND ${assetSeenSql('NULL::uuid')}
         WHERE pm.post_id=p.id ORDER BY pm.position LIMIT 1) cover ON true
       WHERE p.status='published' AND p.visibility='public' AND p.domain_id=$1
       ORDER BY p.published_at DESC NULLS LAST, p.id DESC
       LIMIT 500`, [domainId]);
    return pickRankingImages(styleNames, posts.rows.map((row) => {
      const width = Number(row.width), height = Number(row.height);
      const base = row.asset_id ? `/api/media/${row.asset_id}/content?postId=${encodeURIComponent(row.id)}` : '';
      return { postId: row.id, caption: row.caption ?? '', hashtags: row.hashtags ?? [], likes: Number(row.likes ?? 0),
        publishedAt: row.published_at ? new Date(row.published_at).getTime() : 0,
        image: row.asset_id ? {
          url: base,
          ...(row.has_small ? { smallUrl: base + '&size=small' } : {}),
          ...(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0 ? { width, height } : {}),
        } : null };
    }));
  }

  private publicView(row: ListRow) {
    return { id: row.id, domainId: row.domain_id ?? 'hair', topic: row.topic ?? 'hairstyles', audience: row.audience, countryCode: row.country_code, year: Number(row.year), method: row.method, publishedAt: iso(row.published_at), entries: Number(row.entries ?? 0),
      ...(row.leaders ? { leaders: row.leaders } : {}) };
  }

  private listView(row: ListRow) {
    return { id: row.id, audience: row.audience, countryCode: row.country_code, year: Number(row.year), method: row.method, status: row.status, version: Number(row.version),
      updatedAt: iso(row.updated_at), publishedAt: iso(row.published_at), withdrawnReason: row.withdrawn_reason, entries: Number(row.entries ?? 0) };
  }

  private async loadList(client: SqlClient, id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('That ranking was not found.');
    const rows = await client.query<ListRow>('SELECT * FROM ranking_lists WHERE id=$1', [id]);
    if (!rows.rows.length) throw new NotFoundException('That ranking was not found.');
    const entries = await client.query<{ position: number; style_name: string; evidence: string }>('SELECT position,style_name,evidence FROM ranking_entries WHERE list_id=$1 ORDER BY position', [id]);
    return { ...this.listView({ ...rows.rows[0], entries: entries.rows.length }), sources: rows.rows[0].sources, methodology: rows.rows[0].methodology,
      entries: entries.rows.map((entry) => ({ position: Number(entry.position), styleName: entry.style_name, evidence: entry.evidence })) };
  }

  private async lockList(client: SqlClient, id: string, version: number) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('That ranking was not found.');
    if (!Number.isInteger(version)) throw new BadRequestException('Send the version you opened.');
    const rows = await client.query<ListRow>('SELECT * FROM ranking_lists WHERE id=$1 FOR UPDATE', [id]);
    if (!rows.rows.length) throw new NotFoundException('That ranking was not found.');
    if (Number(rows.rows[0].version) !== version) throw new ConflictException('Someone else changed this ranking. Reload it and try again.');
    return rows.rows[0];
  }

  /** Admins and moderators; returns whether the caller is an admin. */
  private async requireStaff(client: SqlClient, account: ActingAccount) {
    const roles = (await client.query<{ role: string }>("SELECT role FROM staff_roles WHERE identity_id=$1 AND role IN ('admin','moderator')", [account.identityId])).rows.map((row) => row.role);
    if (!roles.length) throw new ForbiddenException('An operator-assigned Matlao review role is required.');
    return roles.includes('admin');
  }

  private async requireAdmin(client: SqlClient, account: ActingAccount) {
    if (!(await this.requireStaff(client, account))) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
  }

  private async audit(client: SqlClient, account: ActingAccount, action: string, resourceId: string, metadata: unknown) {
    await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
      [randomUUID(), account.identityId, account.accountId, action, resourceId, JSON.stringify(metadata)]);
  }
}
