import { logEvent, postWebhook, alertWebhookUrl, type AlertFetch } from '../observability.js';
import { escapeHtml, smtpSender, type MailSender } from '../mailer.js';

/**
 * Who hears about a failure (M-172). Admins choose email addresses and a phone topic in
 * Admin › Alerts; the server's own MATLAO_ALERT_WEBHOOK_URL (M-067) is told as well when set.
 */
export type AlertChannels = { emails: string[]; phoneTopic: string | null };
type Query = { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> };

export const CHANNELS_KEY = 'alert_channels';
export const NO_CHANNELS: AlertChannels = { emails: [], phoneTopic: null };
const EMAIL = /^[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[A-Za-z]{2,}$/;
/** ntfy.sh topics work like a password: anyone who knows the name can read it, so it must be long. */
const TOPIC = /^[A-Za-z0-9_-]{20,64}$/;

/** Stored settings, with anything unreadable left out. */
export function storedChannels(value: unknown): AlertChannels {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    emails: Array.isArray(raw.emails) ? raw.emails.filter((item): item is string => typeof item === 'string' && EMAIL.test(item)).slice(0, 5) : [],
    phoneTopic: typeof raw.phoneTopic === 'string' && TOPIC.test(raw.phoneTopic) ? raw.phoneTopic : null,
  };
}

export async function loadChannels(db: Query): Promise<AlertChannels> {
  return storedChannels((await db.query<{ value: unknown }>('SELECT value FROM platform_settings WHERE key=$1', [CHANNELS_KEY])).rows[0]?.value);
}

/**
 * The people a message goes to. While nobody is named and the server has no address of its own, it
 * goes to the admins' own email addresses: a failure must not wait until someone fills in a form.
 */
export async function whoIsTold(db: Query, webhook: string | null = alertWebhookUrl()): Promise<AlertChannels> {
  const named = await loadChannels(db);
  if (named.emails.length || named.phoneTopic || webhook) return named;
  const admins = await db.query<{ email: string }>(`SELECT DISTINCT lower(i.email) AS email FROM staff_roles s
    JOIN identities i ON i.id=s.identity_id JOIN accounts a ON a.id=i.account_id
    WHERE s.role='admin' AND a.deactivated_at IS NULL AND i.email IS NOT NULL ORDER BY 1`);
  return storedChannels({ emails: admins.rows.map((row) => row.email) });
}

/** What an admin typed, checked. Returns the settings or the sentence to show. */
export function parseChannels(body: unknown): AlertChannels | string {
  const raw = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  if (!Array.isArray(raw.emails) || raw.emails.some((item) => typeof item !== 'string')) return 'Add the email addresses as a list.';
  const emails = [...new Set((raw.emails as string[]).map((item) => item.trim().toLowerCase()).filter(Boolean))];
  if (emails.length > 5) return 'Add at most 5 email addresses.';
  const wrong = emails.find((item) => item.length > 200 || !EMAIL.test(item));
  if (wrong) return `Check this email address: ${wrong.slice(0, 80)}`;
  const topic = typeof raw.phoneTopic === 'string' ? raw.phoneTopic.trim() : '';
  if (topic && !TOPIC.test(topic)) return 'The phone topic needs 20 to 64 letters, numbers, dashes or underscores, so that nobody can guess it.';
  return { emails, phoneTopic: topic || null };
}

export type Told = { told: number; failed: number };
export type TellOptions = { webhook?: string | null; mail?: MailSender | null; fetch?: AlertFetch; timeoutMs?: number };

/** "matlao.com" or "staging.matlao.com": every message says which site it is about. */
export function siteName(origin = process.env.APP_ORIGIN): string {
  try { return new URL(origin ?? '').host; } catch { return 'Matlao'; }
}

/** Sends one message everywhere it should go. Never throws; one broken channel does not stop the others. */
export async function tell(channels: AlertChannels, title: string, message: string, options: TellOptions = {}): Promise<Told> {
  const fetcher = options.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? 5000;
  const webhook = options.webhook === undefined ? alertWebhookUrl() : options.webhook;
  const sends: [string, Promise<unknown>][] = [];
  if (webhook) sends.push(['webhook', postWebhook(fetcher, webhook, `${title}\n${message}`, timeoutMs)]);
  if (channels.phoneTopic) sends.push(['phone', postWebhook(fetcher, `https://ntfy.sh/${channels.phoneTopic}`, message, timeoutMs, title)]);
  if (channels.emails.length) {
    const mail = options.mail === undefined ? defaultMail() : options.mail;
    for (const to of channels.emails) sends.push(['email', mail
      ? mail({ to, subject: title, text: message, html: `<p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>` })
      : Promise.reject(new Error('Email is not set up on this server.'))]);
  }
  const results = await Promise.allSettled(sends.map(([, sent]) => sent));
  let failed = 0;
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') return;
    failed++;
    logEvent({ level: 'warn', event: 'alert_failed', channel: sends[index][0], error: result.reason instanceof Error ? result.reason.name : 'Error' });
  });
  return { told: results.length - failed, failed };
}

let mailSender: MailSender | null | undefined;
function defaultMail() { return mailSender === undefined ? (mailSender = smtpSender()) : mailSender; }

/**
 * Lets the older alerts (a 5xx answer, a job that failed for good, M-067) reach the same people.
 * At most 20 an hour from one process, so a bad hour cannot fill an inbox; `Alerts` already
 * sends one per kind every 10 minutes.
 */
export function alertRelay(db: Query, options: TellOptions & { now?: () => number; perHour?: number } = {}) {
  const now = options.now ?? Date.now, perHour = options.perHour ?? 20;
  let hour = -1, count = 0;
  return async (message: string): Promise<boolean> => {
    const current = Math.floor(now() / 3_600_000);
    if (current !== hour) { hour = current; count = 0; }
    if (count >= perHour) return false;
    count++;
    try {
      // The webhook is told by `Alerts` itself.
      return (await tell(await whoIsTold(db), `${siteName()} needs attention`, message, { ...options, webhook: null })).told > 0;
    } catch { return false; }
  };
}
