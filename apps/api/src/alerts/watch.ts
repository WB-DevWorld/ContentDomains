import { whoIsTold, siteName, tell, type TellOptions } from './channels.js';
import { lookAt, neighbourOf } from './neighbour.js';

/**
 * The watch (M-172). Every minute the API and the worker each say that they run, and whichever
 * comes first looks for what is wrong: a part that failed or went quiet, background work that
 * stands still, and payments or refunds that need a person. Each fault is told once, again when
 * it grows and once a day while it lasts, and once when it is over. Either process can tell that
 * the other has stopped. When both have, the other site tells (neighbour.ts).
 */
type Database = { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount?: number | null }> };
export type Signal = { name: string; state: 'ok' | 'failed'; detail: string; expect_minutes: number | null; failures: number; heard_at: Date | string; ok_at: Date | string | null };
export type Fault = { key: string; message: string; level: number };

export const HEARTBEAT_MINUTES = 3;
/** A payment check runs every 5 minutes and a provider can be away for a moment, so one miss is not told. */
const TOLERATED: Record<string, number> = { money: 1, 'erase-text': 1, /* An hour: people only hear a little later. */ shop: 12, /* A release restarts a site for a minute or two. */ site: 3 };
const JOBS_WAIT_MINUTES = 20;
/** Paystack can take ten working days to pay a refund out, so only a longer wait is told. */
const REFUND_ACCEPTED_DAYS = 14;

const NAMES: Record<string, string> = {
  api: 'The API', worker: 'The worker (photos, posts, payment checks, emails)', 'worker-loop': 'The worker’s regular round',
  backup: 'The database backup', 'file-copy': 'The second copy of members’ files', release: 'The release',
  'shop:purchasing': 'The sending of members’ requests to purchasing', 'erase-text': 'The erasing of deleted text (every hour)', test: 'The test alert', channels: 'Telling everyone who is named', 'money:plans': 'The check of plan payments', 'money:shop': 'The check of shop payments',
  'money:promote': 'The check of Promote payments', 'money:ads': 'The check of ads', 'money:wallet': 'The check of wallet top-ups',
  'site:live': 'matlao.com, looked at every minute from staging,', 'site:staging': 'Staging, looked at every minute from matlao.com,',
  'money:data-plans': 'The check of data plan payments', 'money:bookings': 'The check of booking payments and refunds',
  'money:rates': 'The exchange rates for prices in other currencies',
};
export function partName(name: string) { return NAMES[name] ?? name; }

/** Records what a part of Matlao says about itself. Never throws: a report must not break the work. */
export async function signal(db: Database, name: string, state: 'ok' | 'failed', options: { detail?: string; expectMinutes?: number } = {}): Promise<void> {
  await db.query(`INSERT INTO ops_signals(name,state,detail,expect_minutes,failures,heard_at,ok_at)
    VALUES($1,$2,$3,$4,CASE WHEN $2='failed' THEN 1 ELSE 0 END,now(),CASE WHEN $2='ok' THEN now() END)
    ON CONFLICT(name) DO UPDATE SET state=excluded.state,detail=excluded.detail,expect_minutes=excluded.expect_minutes,heard_at=now(),
      failures=CASE WHEN excluded.state='failed' THEN ops_signals.failures+1 ELSE 0 END,ok_at=coalesce(excluded.ok_at,ops_signals.ok_at)`,
  [name, state, (options.detail ?? '').slice(0, 300), options.expectMinutes ?? null]).catch(() => undefined);
}

/** Runs one regular check and records whether it worked, so that a check that keeps failing is told. */
export async function reported(db: Database, name: string, work: () => Promise<unknown>, onError: () => void): Promise<void> {
  try { await work(); await signal(db, name, 'ok'); }
  catch (error) { onError(); await signal(db, name, 'failed', { detail: error instanceof Error ? error.name : 'Error' }); }
}

/** Is this part of Matlao all right? The sentence to tell, or null. */
export function signalFault(row: Signal, now: number): string | null {
  const name = partName(row.name);
  if (row.name === 'test') return 'This is a test alert, asked for in Admin › Alerts. Nothing is wrong.';
  if (row.state === 'failed') {
    if (row.failures <= (TOLERATED[row.name.split(':')[0]] ?? 0)) return null;
    return `${name} failed${row.failures > 1 ? ` ${row.failures} times in a row` : ''}${row.detail ? `: ${row.detail}` : ''}.`;
  }
  const quiet = Math.floor((now - new Date(row.heard_at).getTime()) / 60_000);
  if (row.expect_minutes !== null && quiet >= row.expect_minutes)
    return `${name} has not been heard for ${quiet < 120 ? `${quiet} minutes` : `${Math.floor(quiet / 60)} hours`}.`;
  return null;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Payments and refunds that wait for a person. Counts only: no names, amounts or references. */
async function paymentFaults(db: Database): Promise<Fault[]> {
  const row = (await db.query<Record<string, number>>(`SELECT
    (SELECT count(*) FROM billing_invoices WHERE status='needs_review')::int AS plans,
    (SELECT count(*) FROM shop_orders WHERE stage='needs-review')::int AS shop,
    (SELECT count(*) FROM wallet_topups WHERE status='needs_review')::int AS wallet,
    (SELECT count(*) FROM promotion_campaigns WHERE status='needs_review')::int + (SELECT count(*) FROM promotion_bundles WHERE status='needs_review')::int AS promote,
    (SELECT count(*) FROM intel_invoices WHERE status='needs_review')::int AS data_plans,
    (SELECT count(*) FROM bookings WHERE status='needs_review')::int + (SELECT count(*) FROM booking_debt_payments WHERE status='needs_review')::int AS bookings,
    (SELECT count(*) FROM bookings WHERE NOT simulated AND (refund_status='failed'
      OR refund_waiting_since < now()-interval '1 hour'
      OR (refund_status='requested' AND coalesce(refund_requested_at,updated_at) < now()-make_interval(days => $1))))::int AS refunds,
    (SELECT count(*) FROM shop_orders WHERE stage='refund-pending' AND NOT simulated)::int AS shop_refunds,
    (SELECT count(*) FROM promotion_campaigns WHERE refund_status='due')::int AS promote_refunds`, [REFUND_ACCEPTED_DAYS])).rows[0];
  if (!row) return [];
  const faults: Fault[] = [];
  const parts = ([['plans', 'plan payment', 'plan payments', 'Admin › Plans'], ['shop', 'shop order', 'shop orders', 'Admin › Shop'],
    ['wallet', 'wallet top-up', 'wallet top-ups', 'Admin › Wallet'], ['promote', 'Promote payment', 'Promote payments', 'Admin › Promotions'],
    ['data_plans', 'data plan payment', 'data plan payments', 'Admin › Data & Intelligence'], ['bookings', 'booking payment', 'booking payments', 'Admin › Bookings']] as const);
  for (const [key, one, many, where] of parts) {
    const count = Number(row[key]);
    if (count > 0) faults.push({ key: `payments:${key}`, level: count, message: `${plural(count, one, many)} could not be matched and ${count === 1 ? 'needs' : 'need'} a person. See ${where}.` });
  }
  const refunds = Number(row.refunds);
  if (refunds > 0) faults.push({ key: 'payments:refunds', level: refunds, message: `${plural(refunds, 'booking refund', 'booking refunds')} failed or ${refunds === 1 ? 'is' : 'are'} not moving. See Admin › Bookings.` });
  for (const [key, one, many, where] of [['shop_refunds', 'shop order waits', 'shop orders wait', 'Admin › Shop'], ['promote_refunds', 'Promote campaign waits', 'Promote campaigns wait', 'Admin › Promotions']] as const) {
    const count = Number(row[key]);
    if (count > 0) faults.push({ key: `payments:${key}`, level: count, message: `${plural(count, one, many)} for a refund. See ${where}.` });
  }
  return faults;
}

/** Everything that is wrong now. */
export async function findFaults(db: Database, now = Date.now()): Promise<Fault[]> {
  const signals = await db.query<Signal>("SELECT * FROM ops_signals WHERE name<>'watch' ORDER BY name");
  const faults: Fault[] = [];
  for (const row of signals.rows) {
    const message = signalFault(row, now);
    if (message) faults.push({ key: `signal:${row.name}`, message, level: 1 });
  }
  const jobs = (await db.query<{ waiting: number; minutes: number }>(`SELECT count(*)::int AS waiting,
    coalesce(floor(extract(epoch FROM now()-min(available_at))/60),0)::int AS minutes FROM jobs WHERE status='pending' AND available_at<=now()`)).rows[0];
  if (jobs && Number(jobs.minutes) >= JOBS_WAIT_MINUTES)
    faults.push({ key: 'jobs:waiting', level: 1, message: `Background work stands still: ${plural(Number(jobs.waiting), 'job waits', 'jobs wait')}, the oldest for ${jobs.minutes} minutes. New photos and posts are not being prepared.` });
  return [...faults, ...await paymentFaults(db)];
}

/** Writes down what is wrong and what is over. */
async function record(db: Database, faults: Fault[]) {
  for (const fault of faults) await db.query(`INSERT INTO ops_faults(key,message,level) VALUES($1,$2,$3)
    ON CONFLICT(key) DO UPDATE SET message=excluded.message,level=excluded.level,
      opened_at=CASE WHEN ops_faults.closed_at IS NULL THEN ops_faults.opened_at ELSE now() END,
      told_at=CASE WHEN ops_faults.closed_at IS NULL THEN ops_faults.told_at END,
      told_level=CASE WHEN ops_faults.closed_at IS NULL THEN least(ops_faults.told_level,excluded.level) ELSE 0 END,
      closed_at=NULL`, [fault.key, fault.message.slice(0, 500), fault.level]);
  await db.query('UPDATE ops_faults SET closed_at=now() WHERE closed_at IS NULL AND NOT key=ANY($1::text[])', [faults.map((fault) => fault.key)]);
}

type FaultRow = { key: string; message: string; level: number; opened_at: string };

/** Looks at the other site and notes the answer. A look never breaks the round. */
async function lookOver(db: Database, options: TellOptions) {
  const neighbour = neighbourOf();
  if (!neighbour) return;
  const wrong = await lookAt(neighbour, options.fetch ?? ((input, init) => fetch(input, init)));
  await signal(db, neighbour.signal, wrong ? 'failed' : 'ok', { detail: wrong ?? '' });
}

/**
 * One round. Only one process does it in any 45 seconds; the others return null.
 * A message that reached nobody stays untold, so the next round tries again.
 */
export async function watchRound(db: Database, options: TellOptions = {}): Promise<{ faults: number; told: number } | null> {
  const claimed = await db.query(`INSERT INTO ops_signals(name,state) VALUES('watch','ok')
    ON CONFLICT(name) DO UPDATE SET heard_at=now() WHERE ops_signals.heard_at<now()-interval '45 seconds' RETURNING name`);
  if (!claimed.rows.length) return null;
  await lookOver(db, options);
  const faults = await findFaults(db);
  await record(db, faults);
  const channels = await whoIsTold(db, options.webhook);
  const site = siteName();
  let told = 0;

  const open = await db.query<FaultRow>(`SELECT key,message,level,opened_at FROM ops_faults
    WHERE closed_at IS NULL AND (told_at IS NULL OR level>told_level OR told_at<now()-interval '1 day') ORDER BY opened_at,key`);
  if (open.rows.length) {
    const sent = await tell(channels, `${site} needs attention`, open.rows.map((row) => row.message).join('\n'), options);
    if (sent.told) {
      told += open.rows.length;
      // One address that no longer works must not stay unnoticed because another one does.
      await signal(db, 'channels', sent.failed ? 'failed' : 'ok', { detail: sent.failed ? `${sent.failed} of ${sent.told + sent.failed} addresses or phones did not take the last message` : '' });
      for (const row of open.rows) await db.query('UPDATE ops_faults SET told_at=now(),told_level=$2 WHERE key=$1 AND closed_at IS NULL', [row.key, row.level]);
      // The test has done its work; the next round says that it is over.
      if (open.rows.some((row) => row.key === 'signal:test')) await db.query("DELETE FROM ops_signals WHERE name='test'");
    }
  }

  // Only a fault that someone was told about is worth an "over" message.
  await db.query('DELETE FROM ops_faults WHERE closed_at IS NOT NULL AND told_at IS NULL');
  const over = await db.query<FaultRow>('SELECT key,message,level,opened_at FROM ops_faults WHERE closed_at IS NOT NULL AND told_level>0 ORDER BY opened_at,key');
  if (over.rows.length) {
    const sent = await tell(channels, `${site}: over`, over.rows.map((row) => `No longer the case: ${row.message}`).join('\n'), options);
    if (sent.told) for (const row of over.rows) await db.query('UPDATE ops_faults SET told_level=0 WHERE key=$1 AND closed_at IS NOT NULL', [row.key]);
  }
  await db.query("DELETE FROM ops_faults WHERE closed_at<now()-interval '30 days'");
  // Only a round that got this far counts as watching (watchState).
  await db.query("UPDATE ops_signals SET ok_at=now() WHERE name='watch'");
  return { faults: faults.length, told };
}

/**
 * For the outside check, which has no sign-in: is the watch running, and did its news reach
 * someone? No detail of what is wrong, because anyone can read this address. A fault of the other
 * site does not count as unheard here: two sites with nobody named would keep each other's fault
 * open for ever.
 */
export async function watchState(db: Database): Promise<{ status: 'ok' | 'attention' | 'not_watching'; unheard: boolean }> {
  const row = (await db.query<{ watching: boolean; open: number; unheard: number }>(`SELECT
    coalesce((SELECT ok_at>now()-interval '5 minutes' FROM ops_signals WHERE name='watch'),false) AS watching,
    (SELECT count(*) FROM ops_faults WHERE closed_at IS NULL)::int AS open,
    (SELECT count(*) FROM ops_faults WHERE closed_at IS NULL AND told_at IS NULL AND key NOT LIKE 'signal:site:%'
      AND opened_at<now()-interval '5 minutes')::int AS unheard`)).rows[0];
  if (!row?.watching) return { status: 'not_watching', unheard: false };
  return { status: Number(row.open) ? 'attention' : 'ok', unheard: Number(row.unheard) > 0 };
}

/** Starts this process's part: its own heartbeat and a round every minute. Returns how to stop it. */
export function startWatch(db: Database, name: 'api' | 'worker', onError: () => void = () => {}): () => void {
  let busy = false;
  const round = async () => {
    if (busy) return;
    busy = true;
    try { await signal(db, name, 'ok', { expectMinutes: HEARTBEAT_MINUTES }); await watchRound(db); }
    catch { onError(); }
    finally { busy = false; }
  };
  void round();
  const timer = setInterval(() => void round(), 60_000);
  timer.unref();
  return () => clearInterval(timer);
}
