import { randomBytes } from 'node:crypto';
import { logEvent, revision, scrub } from './observability.js';

/**
 * Error reporting to GlitchTip (M-125, phase 1), with no extra dependency. GlitchTip accepts
 * the Sentry event format, so a DSN from a GlitchTip project goes in MATLAO_ERROR_DSN.
 * Off when unset. What is sent: the error's type, a scrubbed message, the stack (file names
 * and lines only), route pattern, method, status, request id, revision and environment.
 * Never bodies, headers, cookies, query strings, accounts, emails or addresses.
 */

export type ErrorContext = { source: 'api' | 'worker' | 'web'; route?: string; method?: string; status?: number; requestId?: string; kind?: string };
type Fetch = (input: string, init: RequestInit) => Promise<{ ok: boolean; status: number }>;

/** `https://<key>@<host>/<project>` → where to post and the key; null for anything else. */
export function parseDsn(value: string | undefined): { storeUrl: string; key: string } | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    const project = url.pathname.replace(/^\/+|\/+$/g, '');
    if (!['https:', 'http:'].includes(url.protocol) || !url.username || url.password || !/^\d+$/.test(project)) return null;
    // Plain http only for a host on the private network (no dot in its name, e.g. "glitchtip").
    if (url.protocol === 'http:' && url.hostname.includes('.')) return null;
    return { storeUrl: `${url.protocol}//${url.host}/api/${project}/store/`, key: decodeURIComponent(url.username) };
  } catch { return null; }
}

/** Stack lines as Sentry frames, oldest call first, with node_modules marked as not in the app. */
export function frames(stack: string | undefined) {
  const out: { function: string; filename: string; lineno?: number; colno?: number; in_app: boolean }[] = [];
  for (const line of (stack ?? '').split('\n').slice(1, 40)) {
    const match = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line);
    if (!match) continue;
    const filename = scrub(match[2].replace(/^file:\/\//, '').replace(/^https?:\/\/[^/]+/, '').replace(/^.*\/(apps|node_modules)\//, '$1/'), 160);
    out.push({ function: scrub(match[1] ?? '?', 80), filename, lineno: Number(match[3]), colno: Number(match[4]), in_app: !filename.includes('node_modules') });
  }
  return out.reverse();
}

export class ErrorReporter {
  private readonly target: { storeUrl: string; key: string } | null;
  private readonly fetch: Fetch;
  private readonly now: () => number;
  private readonly seen = new Map<string, number>();
  constructor(options: { dsn?: string; fetch?: Fetch; now?: () => number; environment?: string } = {}) {
    this.target = parseDsn(options.dsn ?? process.env.MATLAO_ERROR_DSN);
    this.fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.now = options.now ?? Date.now;
    this.environment = options.environment ?? environmentName();
  }
  readonly environment: string;
  get enabled() { return this.target !== null; }

  /** Sends one event; the same error at the same place is sent at most once a minute. Never throws. */
  async capture(error: unknown, context: ErrorContext): Promise<boolean> {
    if (!this.target) return false;
    const type = scrub(error instanceof Error ? error.name : typeof error, 60);
    const key = `${context.source}:${type}:${context.route ?? context.kind ?? ''}`;
    const now = this.now(), last = this.seen.get(key);
    if (last !== undefined && now - last < 60_000) return false;
    if (this.seen.size >= 500) this.seen.clear();
    this.seen.set(key, now);
    const tags: Record<string, string> = { source: context.source };
    for (const [k, v] of Object.entries({ route: context.route, method: context.method, status: context.status, requestId: context.requestId, kind: context.kind })) if (v !== undefined) tags[k] = scrub(String(v), 120);
    const event = {
      event_id: randomBytes(16).toString('hex'), timestamp: new Date(now).toISOString(), platform: 'node', level: 'error',
      release: revision(), environment: this.environment, tags,
      exception: { values: [{ type, value: scrub(error instanceof Error ? error.message : String(error), 300), stacktrace: { frames: frames(error instanceof Error ? error.stack : undefined) } }] },
    };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await this.fetch(this.target.storeUrl, {
        method: 'POST', redirect: 'error', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=matlao/1, sentry_key=${this.target.key}` },
        body: JSON.stringify(event),
      });
      if (!response.ok) logEvent({ level: 'warn', event: 'error_report_failed', status: response.status });
      return response.ok;
    } catch (failure) {
      logEvent({ level: 'warn', event: 'error_report_failed', error: failure instanceof Error ? failure.name : 'Error' });
      return false;
    } finally { clearTimeout(timer); }
  }
}

/** "staging", "production" or the APP_ORIGIN host, unless MATLAO_ENVIRONMENT says otherwise. */
export function environmentName(env: NodeJS.ProcessEnv = process.env): string {
  if (env.MATLAO_ENVIRONMENT?.trim()) return scrub(env.MATLAO_ENVIRONMENT.trim(), 40);
  try {
    const host = new URL(env.APP_ORIGIN ?? '').hostname;
    return host === 'matlao.com' || host === 'www.matlao.com' ? 'production' : host.startsWith('staging') ? 'staging' : host || 'development';
  } catch { return 'development'; }
}

let shared: ErrorReporter | undefined;
/** One reporter per process, created on first use. */
export function errorReporter(): ErrorReporter { return shared ??= new ErrorReporter(); }

/** Browser errors relayed by POST /api/client-errors: at most this many a minute from everyone together. */
export const CLIENT_ERRORS_PER_MINUTE = 30;

/** A page path with ids replaced, so one error on many posts groups as one place. */
export function pagePattern(value: unknown): string {
  let path = '/';
  try { path = new URL(String(value), 'https://x.invalid').pathname; } catch { /* keep / */ }
  return scrub(path
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/\/\d+(?=\/|$)/g, '/:n'), 120);
}

/**
 * POST /api/client-errors (M-126): the app posts an uncaught browser error here and the API
 * passes it to GlitchTip. Only the error's type, a scrubbed message, the stack and the page
 * path pattern go on; no address, account, query string or page content. Always answers 204.
 */
export function clientErrors(reporter: Pick<ErrorReporter, 'capture' | 'enabled'> = errorReporter(), now: () => number = Date.now) {
  let minute = 0, count = 0;
  return (req: { body?: unknown }, res: { status(code: number): { end(): void } }) => {
    const m = Math.floor(now() / 60_000);
    if (m !== minute) { minute = m; count = 0; }
    const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : null;
    if (reporter.enabled && body && count < CLIENT_ERRORS_PER_MINUTE && typeof body.message === 'string') {
      count += 1;
      const error = new Error(body.message.slice(0, 300));
      error.name = typeof body.type === 'string' && /^[A-Za-z]{1,40}$/.test(body.type) ? body.type : 'Error';
      error.stack = `${error.name}: ${error.message}\n` + (typeof body.stack === 'string' ? body.stack.slice(0, 4000).split('\n').filter(line => /^\s*at /.test(line)).join('\n') : '');
      void reporter.capture(error, { source: 'web', route: pagePattern(body.page) });
    }
    res.status(204).end();
  };
}
