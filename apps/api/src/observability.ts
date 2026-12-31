import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Request ids, structured log lines and optional alerts (M-067).
 *
 * Log lines are one JSON object each, on stderr, so `docker compose logs api | grep <id>`
 * finds every line for a request. They never carry bodies, cookies, headers, query
 * strings, emails or tokens: routes are logged as their pattern (or the path without
 * its query) and free text passes through `scrub` first.
 */

/** An incoming X-Request-Id is kept only when it is this shape; anything else is replaced. */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
/** Requests slower than this get a log line of their own. */
export const SLOW_REQUEST_MS = 5000;

export type LogFields = Record<string, string | number | boolean | null | undefined>;
export type LogWriter = (fields: LogFields) => void;

export function requestIdFrom(header: unknown): string {
  const value = Array.isArray(header) ? header[0] : header;
  return typeof value === 'string' && REQUEST_ID_PATTERN.test(value) ? value : randomUUID();
}

export function revision(env: NodeJS.ProcessEnv = process.env) {
  return env.APP_REVISION || 'development';
}

/** Shortens free text and removes anything that looks like an email, token or query string. */
export function scrub(text: unknown, max = 200): string {
  let value = typeof text === 'string' ? text : text === undefined || text === null ? '' : String(text);
  value = value
    .replace(/[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)?/g, '[token]')
    .replace(/\b(sk|pk|rk|whsec|ck|cs)[-_][A-Za-z0-9_-]{8,}/g, '[token]')
    .replace(/\?[A-Za-z0-9_.\[\]-]+=[^\s"']*/g, '?[query]')
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, '[token]')
    .replace(/[\r\n\t]+/g, ' ');
  return value.length > max ? value.slice(0, max - 1) + '…' : value;
}

/** Writes one JSON line. The time comes first so lines sort and read naturally. */
export function logEvent(fields: LogFields, write: (line: string) => void = line => { process.stderr.write(line); }) {
  const entry: LogFields = { time: new Date().toISOString(), ...fields };
  for (const key of Object.keys(entry)) if (entry[key] === undefined) delete entry[key];
  try { write(JSON.stringify(entry) + '\n'); } catch { /* logging must never break a request */ }
}

/** The route pattern when Express matched one, else the path with no query string. */
export function routeOf(req: Pick<Request, 'route' | 'baseUrl' | 'originalUrl' | 'url'>): string {
  const pattern = req.route && typeof req.route.path === 'string' ? (req.baseUrl || '') + req.route.path : null;
  const path = pattern ?? String(req.originalUrl || req.url || '').split('?')[0].split('#')[0];
  return scrub(path, 160);
}

/** The alert address, accepted only as plain https with no user name or password in it. */
export function alertWebhookUrl(value = process.env.MATLAO_ALERT_WEBHOOK_URL): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

export type AlertFetch = (input: string, init: RequestInit) => Promise<{ ok: boolean; status: number }>;

/** Posts one message to an incoming webhook, in the shape its host reads. Throws when it was not taken. */
export async function postWebhook(fetcher: AlertFetch, url: string, message: string, timeoutMs: number, title = 'Matlao alert'): Promise<void> {
  const plain = /(^|\.)ntfy\./i.test(new URL(url).hostname);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('Alert webhook timed out', 'TimeoutError')), timeoutMs);
  try {
    const response = await fetcher(url, {
      method: 'POST', redirect: 'error', signal: controller.signal,
      headers: plain ? { 'Content-Type': 'text/plain; charset=utf-8', Title: title } : { 'Content-Type': 'application/json' },
      // `text` for Slack-style hooks, `content` for Discord's own format.
      body: plain ? message : JSON.stringify({ text: message, content: message }),
    });
    if (!response.ok) throw Object.assign(new Error('The alert address did not take the message.'), { status: response.status });
  } finally { clearTimeout(timer); }
}

/**
 * Sends short alerts to an incoming webhook (Slack, Discord, Mattermost, ntfy and the
 * like). At most one alert per key in each window; the rest are counted and the count
 * rides on the next alert. `send` never throws and gives up after the timeout.
 */
export class Alerts {
  private readonly url: string | null;
  private readonly fetch: AlertFetch;
  private readonly relay: ((message: string) => Promise<boolean>) | null;
  private readonly now: () => number;
  private readonly windowMs: number;
  private readonly timeoutMs: number;
  private readonly last = new Map<string, { at: number; suppressed: number }>();
  constructor(options: { url?: string | null; relay?: (message: string) => Promise<boolean>; fetch?: AlertFetch; now?: () => number; windowMs?: number; timeoutMs?: number } = {}) {
    this.url = options.url === undefined ? alertWebhookUrl() : options.url;
    this.fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.relay = options.relay ?? null;
    this.now = options.now ?? Date.now;
    this.windowMs = options.windowMs ?? 10 * 60 * 1000;
    this.timeoutMs = options.timeoutMs ?? 3000;
  }
  get enabled() { return this.url !== null || this.relay !== null; }
  /** Resolves true when an alert was sent, false when off, de-duplicated (within `windowMs`) or the webhook failed. */
  async send(key: string, text: string, windowMs = this.windowMs): Promise<boolean> {
    if (!this.enabled) return false;
    const now = this.now();
    const seen = this.last.get(key);
    if (seen && now - seen.at < windowMs) { seen.suppressed++; return false; }
    if (this.last.size >= 500) for (const [k, v] of this.last) if (now - v.at >= this.windowMs) this.last.delete(k);
    this.last.set(key, { at: now, suppressed: 0 });
    const extra = seen?.suppressed ? ` (${seen.suppressed} more since the last alert)` : '';
    const message = scrub(text, 400) + extra;
    const relayed = this.relay ? this.relay(message).catch(() => false) : Promise.resolve(false);
    if (!this.url) return relayed;
    try {
      await postWebhook(this.fetch, this.url, message, this.timeoutMs);
      await relayed;
      return true;
    } catch (error) {
      const status = (error as { status?: number }).status;
      logEvent({ level: 'warn', event: 'alert_failed', ...(status ? { status } : { error: error instanceof Error ? error.name : 'Error' }), key });
      return relayed;
    }
  }
}

type WithRequestId = Request & { requestId?: string };

/** The request id assigned by `requestContext`, or a new one if the middleware did not run. */
export function requestIdOf(req: Request | undefined): string {
  const r = req as WithRequestId | undefined;
  if (r && typeof r.requestId === 'string') return r.requestId;
  const id = requestIdFrom(undefined);
  if (r) r.requestId = id;
  return id;
}

/**
 * First middleware: assigns the request id, returns it as X-Request-Id and writes one
 * log line for any request slower than `slowMs`.
 */
export function requestContext(options: { log?: LogWriter; slowMs?: number; now?: () => number } = {}) {
  const log = options.log ?? (fields => logEvent(fields));
  const slowMs = options.slowMs ?? SLOW_REQUEST_MS;
  const now = options.now ?? (() => performance.now());
  return (req: Request, res: Response, next: NextFunction) => {
    const id = requestIdFrom(req.headers['x-request-id']);
    (req as WithRequestId).requestId = id;
    res.setHeader('X-Request-Id', id);
    const started = now();
    res.on('finish', () => {
      const durationMs = Math.round(now() - started);
      if (durationMs < slowMs) return;
      log({ level: 'warn', event: 'slow_request', requestId: id, method: req.method, route: routeOf(req), status: res.statusCode, durationMs, revision: revision() });
    });
    next();
  };
}

/** At most this many browser security-policy reports are logged a minute, from all visitors together. */
export const CSP_REPORTS_PER_MINUTE = 30;

/** Where a blocked item came from, without its path or query: an origin, or a keyword such as inline. */
export function blockedSource(value: unknown): string {
  if (typeof value !== 'string' || !value) return 'unknown';
  if (/^(inline|eval|wasm-eval|data|blob|self|trusted-types-policy|trusted-types-sink)$/i.test(value)) return value.toLowerCase();
  try { const url = new URL(value); return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : url.protocol.replace(/:$/, ''); } catch { return 'unknown'; }
}

/**
 * Receives browser security-policy reports (M-085) and writes one `csp_violation` line per
 * report: the directive, where the blocked item came from (origin only) and the page path.
 * No URLs with queries, no samples of code, no addresses. Always answers 204.
 */
export function cspReport(options: { log?: LogWriter; now?: () => number } = {}) {
  const log = options.log ?? (fields => logEvent(fields));
  const now = options.now ?? (() => Date.now());
  let windowStart = 0, count = 0;
  return (req: Request, res: Response) => {
    const minute = Math.floor(now() / 60_000);
    if (minute !== windowStart) { windowStart = minute; count = 0; }
    const body = (req as Request & { body?: unknown }).body;
    const raw = body && typeof body === 'object' ? body as Record<string, unknown> : {};
    const report = raw['csp-report'] && typeof raw['csp-report'] === 'object' ? raw['csp-report'] as Record<string, unknown> : null;
    if (report && count < CSP_REPORTS_PER_MINUTE) {
      count += 1;
      let page = 'unknown';
      // A readable address (M-175) holds a title or a name: only the kind of page is logged.
      try { page = new URL(String(report['document-uri'])).pathname.replace(/^\/looks\/[^/]+\/?$/, '/post/').replace(/^\/people\/[^/]+\/?$/, '/profile/'); } catch { /* keep unknown */ }
      log({
        level: 'warn', event: 'csp_violation',
        directive: scrub(report['effective-directive'] ?? report['violated-directive'], 60),
        blocked: scrub(blockedSource(report['blocked-uri']), 120),
        page: scrub(page, 120),
        revision: revision(),
      });
    }
    res.status(204).end();
  };
}
