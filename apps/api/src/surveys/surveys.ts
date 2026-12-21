import { randomUUID } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService, type SqlClient } from '../database.js';
import { RETENTION_MONTHS, type Visitor } from '../analytics/analytics-events.js';
import type { AccountContext } from '../auth/auth.service.js';

// Quick questions (M-134, migrations 0095-0097): short tap-answer questions around Matlao
// that guide early product and price decisions and feed the aggregated research reports
// (owner, 21 December 2026; monetisation doc section 11). The rules that keep them light:
// - one question at a time, tap answers, always skippable, never blocking a task;
// - at most one per person per week (members: on the server; visitors: in the browser),
//   never twice in one visit (the browser);
// - members see the share for each answer once RESULTS_FLOOR people answered;
// - answers are used only in totals; sensitive questions need the member's own opt-in;
// - staff run the bank from Admin > Questions without code.
// Answers are kept as long as analytics events (63 months, M-125) and leave with the account.

export const SURVEY_PLACEMENTS = ['plans', 'promote', 'business', 'data', 'after_post', 'after_save', 'after_booking', 'after_delivery', 'rankings'] as const;
export type Placement = typeof SURVEY_PLACEMENTS[number];
export const PLACEMENT_LABELS: Record<Placement, string> = {
  plans: 'Plans page',
  promote: 'Promote page',
  business: 'Business profile (organisation settings)',
  data: 'Data & Intelligence page (not built yet)',
  after_post: 'After publishing a post',
  after_save: 'After saving a post',
  after_booking: 'After a booking (bookings not built yet)',
  after_delivery: 'After a shop order arrives',
  rankings: 'Rankings pages',
};
export const AUDIENCES = ['everyone', 'members', 'businesses', 'visitors'] as const;
export type Audience = typeof AUDIENCES[number];
export const AUDIENCE_LABELS: Record<Audience, string> = {
  everyone: 'Everyone, signed in or not',
  members: 'Signed-in members',
  businesses: 'Businesses: organisations and members with a product or service',
  visitors: 'Signed-out visitors only',
};
/** No new question for this many days after a member answers or skips one. */
export const WEEK_DAYS = 7;
/** Members see the shares only once this many people answered: small groups stay private. */
export const RESULTS_FLOOR = 20;
export const MAX_CHOICES = 6;

export type Choice = { key: string; label: string };
type QuestionRow = {
  id: string; prompt: string; choices: Choice[]; placements: string[]; audience: Audience; topic: string;
  sensitive: boolean; show_results: boolean; active: boolean; sort: number; created_at: Date; updated_at: Date;
};
export type QuestionInput = {
  prompt: string; choices: Choice[]; placements: Placement[]; audience: Audience; topic: string;
  sensitive: boolean; showResults: boolean; active: boolean; sort: number;
};
export type Results = { total: number; enough: boolean; floor: number; shares: { key: string; label: string; percent: number }[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KEY = /^[a-z0-9_]{1,24}$/;
const TOPIC = /^[a-z]+(_[a-z]+){0,3}$/;
const DAY_MS = 86400000;

export function parsePlacement(value: unknown): Placement {
  if (!(SURVEY_PLACEMENTS as readonly unknown[]).includes(value)) throw new BadRequestException('Unknown place for a question.');
  return value as Placement;
}

const clean = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max + 1) : '';

/** A question from Admin > Questions, checked. Choice keys come from the labels when not given. */
export function parseQuestion(value: unknown): QuestionInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Send the question as an object.');
  const body = value as Record<string, unknown>;
  const prompt = clean(body.prompt, 140);
  if (prompt.length < 5 || prompt.length > 140) throw new BadRequestException('Write the question in 5 to 140 characters.');
  if (!Array.isArray(body.choices) || body.choices.length < 2 || body.choices.length > MAX_CHOICES) throw new BadRequestException(`Give 2 to ${MAX_CHOICES} answers.`);
  const choices: Choice[] = body.choices.map((raw, index) => {
    const item: Record<string, unknown> = raw && typeof raw === 'object' ? raw as Record<string, unknown> : { label: raw };
    const label = clean(item.label, 60);
    if (!label || label.length > 60) throw new BadRequestException('Each answer needs 1 to 60 characters.');
    const fallback = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || `answer_${index + 1}`;
    const key = typeof item.key === 'string' && item.key ? item.key : fallback;
    if (!KEY.test(key)) throw new BadRequestException('Answer keys use lower-case letters, digits and _ only.');
    return { key, label };
  });
  if (new Set(choices.map(c => c.key)).size !== choices.length) throw new BadRequestException('Two answers are the same. Make each one different.');
  if (!Array.isArray(body.placements) || body.placements.length < 1) throw new BadRequestException('Choose at least one place for the question.');
  const placements = [...new Set(body.placements.map(parsePlacement))];
  if (!(AUDIENCES as readonly unknown[]).includes(body.audience)) throw new BadRequestException('Choose who sees the question.');
  const topic = body.topic === undefined || body.topic === '' ? 'general' : String(body.topic);
  if (!TOPIC.test(topic)) throw new BadRequestException('The topic uses lower-case words joined by _, such as price_check.');
  const sort = body.sort === undefined ? 100 : Number(body.sort);
  if (!Number.isInteger(sort) || sort < 0 || sort > 1000) throw new BadRequestException('Order is a whole number from 0 to 1000.');
  const audience = body.audience as Audience;
  const sensitive = body.sensitive === true;
  if (sensitive && audience === 'visitors') throw new BadRequestException('Sensitive questions go only to members who agreed to them, never to visitors.');
  return { prompt, choices, placements, audience, topic, sensitive, showResults: body.showResults !== false, active: body.active === true, sort };
}

/** The shares to show back, or only the count while fewer than RESULTS_FLOOR people answered. */
export function shareOf(choices: Choice[], counts: Record<string, number>, floor = RESULTS_FLOOR): Results {
  const total = choices.reduce((sum, c) => sum + (counts[c.key] ?? 0), 0);
  const enough = total >= floor;
  return {
    total, enough, floor,
    shares: enough ? choices.map(c => ({ key: c.key, label: c.label, percent: Math.round(((counts[c.key] ?? 0) / total) * 100) })) : [],
  };
}

type Member = { kind: string; plan: string; country: string | null; prompted: Date | null; optOut: boolean; sensitive: boolean; business: boolean };

@Injectable()
export class SurveyService {
  constructor(private readonly db: DatabaseService, private readonly now: () => number = Date.now) {}

  private async member(client: Pick<SqlClient, 'query'>, accountId: string): Promise<Member | null> {
    const row = (await client.query<{ kind: string; plan: string; country: string | null; prompted: Date | null; opt_out: boolean; sensitive: boolean; business: boolean }>(
      `SELECT a.kind,a.plan,a.country,a.survey_prompted_at AS prompted,a.survey_opt_out AS opt_out,a.survey_sensitive_opt_in AS sensitive,
         (a.kind='organization' OR EXISTS (SELECT 1 FROM content_offerings o WHERE o.account_id=a.id AND o.status='active')) AS business
       FROM accounts a WHERE a.id=$1`, [accountId])).rows[0];
    return row ? { kind: row.kind, plan: row.plan, country: row.country, prompted: row.prompted ? new Date(row.prompted) : null, optOut: row.opt_out, sensitive: row.sensitive, business: row.business } : null;
  }

  private until(member: Member): string | null {
    if (!member.prompted) return null;
    const next = member.prompted.getTime() + WEEK_DAYS * DAY_MS;
    return next > this.now() ? new Date(next).toISOString() : null;
  }

  private audiences(member: Member | null): Audience[] {
    if (!member) return ['everyone', 'visitors'];
    return member.business ? ['everyone', 'members', 'businesses'] : ['everyone', 'members'];
  }

  /**
   * GET /api/surveys/next?placement=…: one question for this person here, or none. A member
   * gets `until` while their weekly limit runs, so the browser does not ask again before it.
   */
  async next(visitor: Visitor, placementValue: unknown) {
    const placement = parsePlacement(placementValue);
    let member: Member | null = null;
    if (visitor.accountId) {
      member = await this.member(this.db, visitor.accountId);
      if (!member) return { question: null };
      if (member.optOut) return { question: null, off: true };
      const until = this.until(member);
      if (until) return { question: null, until };
    } else if (!visitor.visitorHash) return { question: null };
    const row = (await this.db.query<QuestionRow>(
      `SELECT q.id,q.prompt,q.choices FROM survey_questions q
       WHERE q.active AND $1::text = ANY(q.placements) AND q.audience = ANY($2::text[]) AND (NOT q.sensitive OR $3::boolean)
         AND NOT EXISTS (SELECT 1 FROM survey_answers a WHERE a.question_id=q.id AND
           (($4::uuid IS NOT NULL AND a.account_id=$4::uuid) OR ($4::uuid IS NULL AND a.account_id IS NULL AND a.visitor_hash=$5::text)))
       ORDER BY q.sort, random() LIMIT 1`,
      [placement, this.audiences(member), member?.sensitive === true, visitor.accountId, visitor.visitorHash])).rows[0];
    return { question: row ? { id: row.id, prompt: row.prompt, choices: row.choices, placement } : null };
  }

  /**
   * POST /api/surveys/answers {question, placement, choice | skip, subject?}. Records one
   * answer or skip, starts the member's week, and returns the shares when the question shows
   * them. A second answer to the same question, or a question outside the weekly limit, is
   * not recorded and is not an error: measurement must not get in the way.
   */
  async answer(visitor: Visitor, value: unknown) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Send the answer as an object.');
    const body = value as Record<string, unknown>;
    if (typeof body.question !== 'string' || !UUID.test(body.question)) throw new BadRequestException('Unknown question.');
    const placement = parsePlacement(body.placement);
    const skip = body.skip === true;
    const choice = skip ? null : body.choice;
    if (!skip && (typeof choice !== 'string' || !KEY.test(choice))) throw new BadRequestException('Choose an answer, or skip.');
    const subject = typeof body.subject === 'string' && UUID.test(body.subject) ? body.subject.toLowerCase() : null;
    if (!visitor.accountId && !visitor.visitorHash) return { recorded: false, results: null };
    return this.db.transaction(async (client) => {
      const question = (await client.query<QuestionRow>('SELECT * FROM survey_questions WHERE id=$1', [body.question])).rows[0];
      if (!question || !question.active || !question.placements.includes(placement)) throw new NotFoundException('This question is no longer asked.');
      if (choice !== null && !question.choices.some(c => c.key === choice)) throw new BadRequestException('Choose one of the answers given.');
      let member: Member | null = null;
      if (visitor.accountId) {
        member = (await client.query<{ id: string }>('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [visitor.accountId])).rows[0] ? await this.member(client, visitor.accountId) : null;
        if (!member) throw new NotFoundException('This account is unavailable.');
      }
      if (!this.audiences(member).includes(question.audience) || (question.sensitive && member?.sensitive !== true)) throw new ForbiddenException('This question is not for this account.');
      const limited = member ? (member.optOut || this.until(member) !== null) : false;
      let recorded = false;
      if (!limited) {
        const inserted = await client.query(
          `INSERT INTO survey_answers(id,question_id,choice,skipped,account_id,visitor_hash,placement,subject_id,plan,kind,country)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING RETURNING id`,
          [randomUUID(), question.id, choice, skip, visitor.accountId, visitor.accountId ? null : visitor.visitorHash, placement, subject,
            member?.plan ?? null, member?.kind ?? null, member?.country ?? null]);
        recorded = inserted.rows.length > 0;
        if (member) await client.query('UPDATE accounts SET survey_prompted_at=$2 WHERE id=$1', [visitor.accountId, new Date(this.now())]);
      }
      const until = member ? new Date(this.now() + WEEK_DAYS * DAY_MS).toISOString() : null;
      const results = question.show_results && !skip ? await this.resultsFor(client, question) : null;
      return { recorded, until: limited && member ? this.until(member) : until, results };
    });
  }

  private async resultsFor(client: Pick<SqlClient, 'query'>, question: Pick<QuestionRow, 'id' | 'choices'>, floor = RESULTS_FLOOR): Promise<Results> {
    const counts = Object.fromEntries((await client.query<{ choice: string; n: number }>(
      'SELECT choice,count(*)::int AS n FROM survey_answers WHERE question_id=$1 AND NOT skipped GROUP BY choice', [question.id])).rows.map(r => [r.choice, Number(r.n)]));
    return shareOf(question.choices, counts, floor);
  }

  /** GET /api/surveys/results?page=: questions whose shares members may see, newest first, 20 a page. */
  async results(pageValue: unknown) {
    const page = Math.max(1, Math.min(50, Number.parseInt(String(pageValue ?? '1'), 10) || 1));
    const rows = (await this.db.query<QuestionRow & { total: number; counts: Record<string, number> | null }>(
      `SELECT q.id,q.prompt,q.choices,q.active,q.updated_at,
         (SELECT jsonb_object_agg(choice,n) FROM (SELECT choice,count(*)::int AS n FROM survey_answers a WHERE a.question_id=q.id AND NOT a.skipped GROUP BY choice) c) AS counts,
         (SELECT count(*)::int FROM survey_answers a WHERE a.question_id=q.id AND NOT a.skipped) AS total
       FROM survey_questions q WHERE q.show_results AND NOT q.sensitive
         AND (SELECT count(*) FROM survey_answers a WHERE a.question_id=q.id AND NOT a.skipped) >= $1
       ORDER BY q.updated_at DESC, q.id LIMIT 21 OFFSET $2`, [RESULTS_FLOOR, (page - 1) * 20])).rows;
    return {
      items: rows.slice(0, 20).map(r => ({ id: r.id, prompt: r.prompt, active: r.active, results: shareOf(r.choices, r.counts ?? {}) })),
      page, more: rows.length > 20, floor: RESULTS_FLOOR,
    };
  }

  /** GET /api/surveys/settings: the member's own switches and when the next question may come. */
  async settings(account: AccountContext) {
    const member = await this.member(this.db, account.accountId);
    if (!member) throw new NotFoundException('This account is unavailable.');
    const answered = (await this.db.query<{ n: number }>('SELECT count(*)::int AS n FROM survey_answers WHERE account_id=$1 AND NOT skipped', [account.accountId])).rows[0]?.n ?? 0;
    return { on: !member.optOut, sensitive: member.sensitive, until: this.until(member), answered: Number(answered) };
  }

  /** PUT /api/surveys/settings {on?, sensitive?}. */
  async updateSettings(account: AccountContext, value: unknown) {
    const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    if (body.on !== undefined && typeof body.on !== 'boolean') throw new BadRequestException('Send on as true or false.');
    if (body.sensitive !== undefined && typeof body.sensitive !== 'boolean') throw new BadRequestException('Send sensitive as true or false.');
    await this.db.query(`UPDATE accounts SET survey_opt_out=coalesce(NOT $2::boolean,survey_opt_out),survey_sensitive_opt_in=coalesce($3::boolean,survey_sensitive_opt_in) WHERE id=$1`,
      [account.accountId, body.on ?? null, body.sensitive ?? null]);
    return this.settings(account);
  }

  /** GET /api/admin/surveys: the whole bank with counts for each answer. Staff see counts at any size; nothing names who answered. */
  async adminList(account: AccountContext) {
    await requireAdmin(this.db, account);
    const rows = (await this.db.query<QuestionRow & { counts: Record<string, number> | null; skipped: number; week: number; members: number; visitors: number }>(
      `SELECT q.*,
         (SELECT jsonb_object_agg(choice,n) FROM (SELECT choice,count(*)::int AS n FROM survey_answers a WHERE a.question_id=q.id AND NOT a.skipped GROUP BY choice) c) AS counts,
         (SELECT count(*)::int FROM survey_answers a WHERE a.question_id=q.id AND a.skipped) AS skipped,
         (SELECT count(*)::int FROM survey_answers a WHERE a.question_id=q.id AND NOT a.skipped AND a.created_at > now() - interval '7 days') AS week,
         (SELECT count(*)::int FROM survey_answers a WHERE a.question_id=q.id AND NOT a.skipped AND a.account_id IS NOT NULL) AS members,
         (SELECT count(*)::int FROM survey_answers a WHERE a.question_id=q.id AND NOT a.skipped AND a.account_id IS NULL) AS visitors
       FROM survey_questions q ORDER BY q.active DESC, q.sort, q.created_at`)).rows;
    return {
      questions: rows.map(r => ({
        id: r.id, prompt: r.prompt, choices: r.choices, placements: r.placements, audience: r.audience, topic: r.topic,
        sensitive: r.sensitive, showResults: r.show_results, active: r.active, sort: r.sort, updatedAt: r.updated_at,
        counts: r.counts ?? {}, skipped: Number(r.skipped), lastWeek: Number(r.week), members: Number(r.members), visitors: Number(r.visitors),
        answered: Object.values(r.counts ?? {}).reduce((sum, n) => sum + Number(n), 0),
      })),
      placements: SURVEY_PLACEMENTS.map(p => ({ key: p, label: PLACEMENT_LABELS[p] })),
      audiences: AUDIENCES.map(a => ({ key: a, label: AUDIENCE_LABELS[a] })),
      rules: { weekDays: WEEK_DAYS, resultsFloor: RESULTS_FLOOR, maxChoices: MAX_CHOICES, retentionMonths: RETENTION_MONTHS },
    };
  }

  /** POST /api/admin/surveys: a new question (off unless active is sent). */
  async adminCreate(account: AccountContext, value: unknown) {
    const input = parseQuestion(value);
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      const id = randomUUID();
      await client.query(`INSERT INTO survey_questions(id,prompt,choices,placements,audience,topic,sensitive,show_results,active,sort,created_by)
        VALUES($1,$2,$3::jsonb,$4::text[],$5,$6,$7,$8,$9,$10,$11)`,
        [id, input.prompt, JSON.stringify(input.choices), input.placements, input.audience, input.topic, input.sensitive, input.showResults, input.active, input.sort, account.identityId]);
      await audit(client, account, id, { after: input });
      return { id };
    });
  }

  /**
   * PUT /api/admin/surveys/:id: change a question, or send {active} alone to switch it on or
   * off. Once anyone answered, its answers keep their keys: labels may be reworded, but no
   * answer may be added or removed (make a new question instead), so the counts stay true.
   */
  async adminUpdate(account: AccountContext, id: string, value: unknown) {
    if (!UUID.test(id)) throw new NotFoundException('This question does not exist.');
    const body = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      const before = (await client.query<QuestionRow>('SELECT * FROM survey_questions WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!before) throw new NotFoundException('This question does not exist.');
      const onlySwitch = Object.keys(body).length === 1 && typeof body.active === 'boolean';
      if (onlySwitch) {
        await client.query('UPDATE survey_questions SET active=$2,updated_at=now() WHERE id=$1', [id, body.active]);
        await audit(client, account, id, { active: body.active, before: before.active });
        return { id, active: body.active };
      }
      const input = parseQuestion(body);
      const answered = (await client.query<{ n: number }>('SELECT count(*)::int AS n FROM survey_answers WHERE question_id=$1', [id])).rows[0]?.n ?? 0;
      if (Number(answered) > 0) {
        const keys = (list: Choice[]) => list.map(c => c.key).sort().join(',');
        if (keys(before.choices) !== keys(input.choices)) throw new BadRequestException('People have answered this question, so its answers can be reworded but not added or removed. Make a new question instead.');
      }
      await client.query(`UPDATE survey_questions SET prompt=$2,choices=$3::jsonb,placements=$4::text[],audience=$5,topic=$6,sensitive=$7,show_results=$8,active=$9,sort=$10,updated_at=now() WHERE id=$1`,
        [id, input.prompt, JSON.stringify(input.choices), input.placements, input.audience, input.topic, input.sensitive, input.showResults, input.active, input.sort]);
      await audit(client, account, id, { before: { prompt: before.prompt, choices: before.choices, placements: before.placements, audience: before.audience, active: before.active }, after: input });
      return { id, active: input.active };
    });
  }

  /** Deletes answers older than the analytics retention (63 months), in small batches. */
  prune(limit = 5000): Promise<number> { return pruneSurveyAnswers(this.db, limit); }
}

/** The worker's hourly retention sweep for answers, the same 63 months as analytics events (M-125). */
export async function pruneSurveyAnswers(db: Pick<SqlClient, 'query'>, limit = 5000): Promise<number> {
  const result = await db.query(
    'DELETE FROM survey_answers WHERE id IN (SELECT id FROM survey_answers WHERE created_at < now() - make_interval(months => $1::int) LIMIT $2::int)',
    [RETENTION_MONTHS, limit]);
  return result.rowCount ?? 0;
}

async function requireAdmin(client: Pick<SqlClient, 'query'>, account: AccountContext) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}

async function audit(client: Pick<SqlClient, 'query'>, account: AccountContext, id: string, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), account.identityId, account.accountId, 'admin.survey_question', id, JSON.stringify(metadata)]);
}
