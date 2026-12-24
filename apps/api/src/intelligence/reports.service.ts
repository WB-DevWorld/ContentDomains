import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { isStagingOrigin } from '../billing/woocommerce.js';
import { MINIMUM_GROUP, countFigures, lineKey, type Figure } from './report-figures.js';

// Data & Intelligence reports (M-156). An admin starts a report for a finished month or quarter;
// the server counts Matlao's own figures (report-figures.ts) and nobody can type one in. Staff
// write the summary and add research, each with its source. Anyone can see which reports exist;
// reading one needs a paid Data & Intelligence plan. Published reports do not change: an admin
// takes one back to draft first.

export const MAX_FINDINGS = 30;
type Query = Pick<SqlClient, 'query'>;
type Finding = { heading: string; text: string; source: string; url: string; date: string };
type ReportRow = {
  id: string; kind: 'month' | 'quarter'; starts_on: string; ends_on: string; title: string; summary: string; matlao: Figure[] | string; left_out: string[] | string;
  findings: Finding[] | string; status: 'draft' | 'published'; version: number; counted_at: Date | string; published_at: Date | string | null; announced_at: Date | string | null;
};
const COLUMNS = `id,kind,to_char(starts_on,'YYYY-MM-DD') AS starts_on,to_char(ends_on,'YYYY-MM-DD') AS ends_on,title,summary,matlao,left_out,findings,status,version,counted_at,published_at,announced_at`;
const json = <T>(value: T | string): T => (typeof value === 'string' ? JSON.parse(value) as T : value);
const iso = (value: Date | string | null) => (value === null ? null : new Date(value).toISOString());
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2027-01" as a month, or as the quarter it starts. Only periods that are over can be counted. */
export function reportPeriod(kind: unknown, start: unknown, now: number) {
  if (kind !== 'month' && kind !== 'quarter') throw new BadRequestException('Choose a month or a quarter.');
  const match = typeof start === 'string' ? /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(start) : null;
  if (!match) throw new BadRequestException('Choose the month the report starts.');
  const year = Number(match[1]), month = Number(match[2]) - 1;
  if (kind === 'quarter' && month % 3 !== 0) throw new BadRequestException('A quarter starts in January, April, July or October.');
  const end = Date.UTC(year, month + (kind === 'month' ? 1 : 3), 1);
  if (end > now) throw new BadRequestException('This period is not over yet, so it cannot be counted.');
  return { kind: kind as 'month' | 'quarter', starts: `${start}-01`, ends: new Date(end).toISOString().slice(0, 10), label: periodLabel(kind, `${start}-01`) };
}

function periodLabel(kind: string, starts: string) {
  const [year, month] = starts.split('-').map(Number);
  return kind === 'month' ? `${MONTHS[month - 1]} ${year}` : `${MONTHS[month - 1]} to ${MONTHS[month + 1]} ${year}`;
}

function plain(value: unknown, label: string, max: number, required = true): string {
  const text = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
  if (required && !text) throw new BadRequestException(`${label} is missing.`);
  if (text.length > max || /<\/?[a-z!][^>]*>/iu.test(text)) throw new BadRequestException(`${label} must be plain text of up to ${max} characters.`);
  return text;
}

/** Research: no line without where it comes from and when. */
export function parseFindings(value: unknown, now: number): Finding[] {
  if (!Array.isArray(value) || value.length > MAX_FINDINGS) throw new BadRequestException(`Add up to ${MAX_FINDINGS} research notes.`);
  return value.map((item, index) => {
    const body = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const at = `Research note ${index + 1}`;
    const url = plain(body.url, `${at}: the source’s web address`, 500);
    let parsed: URL | null = null;
    try { parsed = new URL(url); } catch { parsed = null; }
    if (parsed?.protocol !== 'https:' || parsed.username || parsed.password) throw new BadRequestException(`${at}: the source’s web address must start with https://.`);
    // As it is stored: accents take more room than they do on the screen.
    if (parsed.href.length > 500) throw new BadRequestException(`${at}: the source’s web address is too long.`);
    const date = typeof body.date === 'string' ? body.date : '';
    const time = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date || time > now) throw new BadRequestException(`${at}: give the date of the source.`);
    return { heading: plain(body.heading, `${at}: the heading`, 120), text: plain(body.text, `${at}: the text`, 1500), source: plain(body.source, `${at}: the source`, 200), url: parsed.href, date };
  });
}

@Injectable()
export class IntelReportsService {
  private readonly env: NodeJS.ProcessEnv;
  private readonly now: () => number;
  constructor(private readonly db: DatabaseService, options: { env?: NodeJS.ProcessEnv; now?: () => number } = {}) {
    this.env = options.env ?? process.env;
    this.now = options.now ?? Date.now;
  }

  // ---------- Readers ----------

  /** Which reports are out. Titles only: what is in them needs a plan. */
  async list() {
    const rows = await this.db.query<ReportRow>(`SELECT ${COLUMNS} FROM intel_reports WHERE status='published' ORDER BY ends_on DESC,kind DESC LIMIT 60`);
    return { staging: isStagingOrigin(this.env), reports: rows.rows.map((row) => this.head(row)) };
  }

  async read(account: ActingAccount, id: unknown) {
    const admin = await isAdmin(this.db, account);
    if (!admin) {
      const paid = await this.db.query("SELECT 1 FROM intel_subscriptions WHERE account_id=$1 AND status='active' AND paid_through>$2", [account.accountId, new Date(this.now()).toISOString()]);
      if (!paid.rows[0]) throw new ForbiddenException('Reading reports needs a Data & Intelligence plan.');
    }
    const row = await this.row(this.db, id);
    if (row.status !== 'published' && !admin) throw new NotFoundException('Report not found.');
    const leftOut = new Set(json(row.left_out));
    return {
      ...this.head(row), staging: isStagingOrigin(this.env), draft: row.status === 'draft', countedAt: iso(row.counted_at), minimumGroup: MINIMUM_GROUP, findings: json(row.findings),
      figures: json(row.matlao).map((item) => ({ ...item, rows: item.rows.filter((line) => !leftOut.has(lineKey(item, line))) })),
    };
  }

  private head(row: ReportRow) {
    return { id: row.id, kind: row.kind, period: periodLabel(row.kind, row.starts_on), title: row.title, summary: row.summary, publishedAt: iso(row.published_at) };
  }

  private async row(client: Query, id: unknown, lock = false): Promise<ReportRow> {
    if (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new NotFoundException('Report not found.');
    const row = (await client.query<ReportRow>(`SELECT ${COLUMNS} FROM intel_reports WHERE id=$1${lock ? ' FOR UPDATE' : ''}`, [id])).rows[0];
    if (!row) throw new NotFoundException('Report not found.');
    return row;
  }

  // ---------- Admin ----------

  private adminRow(row: ReportRow) {
    return { ...this.head(row), status: row.status, announced: row.announced_at !== null, version: Number(row.version), countedAt: iso(row.counted_at), figures: json(row.matlao), leftOut: json(row.left_out), findings: json(row.findings) };
  }

  async adminList(account: ActingAccount) {
    await requireAdmin(this.db, account);
    const rows = await this.db.query<ReportRow>(`SELECT ${COLUMNS} FROM intel_reports ORDER BY (status='draft') DESC,ends_on DESC,kind DESC LIMIT 60`);
    return { staging: isStagingOrigin(this.env), minimumGroup: MINIMUM_GROUP, reports: rows.rows.map((row) => this.adminRow(row)) };
  }

  async start(account: ActingAccount, value: unknown) {
    await requireAdmin(this.db, account);
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const period = reportPeriod(body.kind, body.start, this.now());
    const figures = await countFigures(this.db, period.starts, period.ends);
    return this.db.transaction(async (client) => {
      const row = (await client.query<ReportRow>(
        `INSERT INTO intel_reports(id,kind,starts_on,ends_on,title,matlao,counted_at,created_by) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8) ON CONFLICT (kind,starts_on) DO NOTHING RETURNING ${COLUMNS}`,
        [randomUUID(), period.kind, period.starts, period.ends, `Hair and beauty on Matlao, ${period.label}`, JSON.stringify(figures), new Date(this.now()).toISOString(), account.identityId])).rows[0];
      if (!row) throw new ConflictException('There is already a report for this period.');
      await audit(client, account, 'admin.intel_report_started', row.id, { kind: period.kind, starts: period.starts });
      return this.adminRow(row);
    });
  }

  /** Saves the words, the research and the lines left out. {recount: true} counts a draft's figures again. */
  async save(account: ActingAccount, id: unknown, value: unknown) {
    await requireAdmin(this.db, account);
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const title = plain(body.title, 'The title', 140), summary = plain(body.summary, 'The summary', 2000, false);
    const findings = parseFindings(body.findings, this.now());
    return this.db.transaction(async (client) => {
      const row = await this.draft(client, id, body.version);
      const figures = body.recount === true ? await countFigures(client, row.starts_on, row.ends_on) : json(row.matlao);
      // A line left out before stays left out when a later count finds it again.
      const before = json(row.left_out);
      const keys = (counted: Figure[]) => counted.flatMap((item) => item.rows.map((line) => lineKey(item, line)));
      const lines = new Set([...keys(figures), ...keys(json(row.matlao))]);
      if (!Array.isArray(body.leftOut)) throw new BadRequestException('Say which lines to leave out.');
      const leftOut = [...new Set(body.leftOut as string[])].filter((key) => lines.has(key));
      leftOut.push(...before.filter((key) => !lines.has(key)));
      const saved = (await client.query<ReportRow>(
        `UPDATE intel_reports SET title=$2,summary=$3,findings=$4::jsonb,left_out=$5::jsonb,matlao=$6::jsonb,counted_at=$7,version=version+1,updated_at=now() WHERE id=$1 RETURNING ${COLUMNS}`,
        [row.id, title, summary, JSON.stringify(findings), JSON.stringify(leftOut), JSON.stringify(figures), body.recount === true ? new Date(this.now()).toISOString() : iso(row.counted_at)])).rows[0];
      return this.adminRow(saved);
    });
  }

  /** Publishes a draft, exactly as last saved, and tells everyone with a plan. */
  async publish(account: ActingAccount, id: unknown, value: unknown) {
    await requireAdmin(this.db, account);
    return this.db.transaction(async (client) => {
      const row = await this.draft(client, id, (value as { version?: unknown } | null)?.version);
      const leftOut = new Set(json(row.left_out));
      const shown = json(row.matlao).some((item) => item.rows.some((line) => !leftOut.has(lineKey(item, line))));
      if (!shown && !json(row.findings).length) throw new ConflictException(`There is nothing to publish yet: no Matlao figure covers ${MINIMUM_GROUP} people, and no research was added.`);
      if (!row.summary) throw new BadRequestException('Write the summary first.');
      const now = new Date(this.now()).toISOString();
      const saved = (await client.query<ReportRow>(`UPDATE intel_reports SET status='published',published_at=$2,published_by=$3,announced_at=coalesce(announced_at,$2),version=version+1,updated_at=now() WHERE id=$1 RETURNING ${COLUMNS}`, [row.id, now, account.identityId])).rows[0];
      await audit(client, account, 'admin.intel_report_published', row.id, { kind: row.kind, starts: row.starts_on });
      // One notice for each report and plan holder, also when it is corrected and published again.
      await client.query(
        `INSERT INTO notifications(id,account_id,event_key,kind,title,body)
         SELECT gen_random_uuid(),s.account_id,'intel:report:'||$1::text||':'||s.account_id,'billing','A new report is ready',$2 FROM intel_subscriptions s WHERE s.status='active' AND s.paid_through>$3
         ON CONFLICT (event_key) DO NOTHING`, [row.id, `${row.title}. Read it in Data & Intelligence.`, now]);
      return this.adminRow(saved);
    });
  }

  /** Takes a published report back to draft, so a mistake can be corrected. Readers no longer see it. */
  async withdraw(account: ActingAccount, id: unknown) {
    await requireAdmin(this.db, account);
    return this.db.transaction(async (client) => {
      const row = await this.row(client, id, true);
      if (row.status !== 'published') throw new ConflictException('This report is not published.');
      const saved = (await client.query<ReportRow>(`UPDATE intel_reports SET status='draft',published_at=NULL,published_by=NULL,version=version+1,updated_at=now() WHERE id=$1 RETURNING ${COLUMNS}`, [row.id])).rows[0];
      await audit(client, account, 'admin.intel_report_withdrawn', row.id, { kind: row.kind, starts: row.starts_on });
      return this.adminRow(saved);
    });
  }

  async remove(account: ActingAccount, id: unknown) {
    await requireAdmin(this.db, account);
    return this.db.transaction(async (client) => {
      const row = await this.row(client, id, true);
      if (row.status !== 'draft') throw new ConflictException('Take the report back to draft first.');
      if (row.announced_at) throw new ConflictException('Plan holders were told about this report, so it can’t be deleted. Correct it and publish it again.');
      await client.query('DELETE FROM intel_reports WHERE id=$1', [row.id]);
      await audit(client, account, 'admin.intel_report_deleted', row.id, { kind: row.kind, starts: row.starts_on });
      return { deleted: true };
    });
  }

  private async draft(client: Query, id: unknown, version: unknown): Promise<ReportRow> {
    const row = await this.row(client, id, true);
    if (row.status !== 'draft') throw new ConflictException('This report is published. Take it back to draft to change it.');
    if (Number(row.version) !== version) throw new ConflictException('Someone else changed this report. Refresh the page to see it.');
    return row;
  }
}

async function isAdmin(client: Query, account: ActingAccount) {
  return (await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId])).rows.length > 0;
}
async function requireAdmin(client: Query, account: ActingAccount) {
  if (!await isAdmin(client, account)) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}
async function audit(client: Query, account: ActingAccount, action: string, id: string, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)', [randomUUID(), account.identityId, account.accountId, action, id, JSON.stringify(metadata)]);
}
