import { timingSafeEqual, createHash } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { NextFunction, Request, Response } from 'express';
import { revision } from './observability.js';

/**
 * Prometheus metrics (M-125, phase 1). GET /api/metrics answers in the Prometheus text
 * format, only with `Authorization: Bearer <MATLAO_METRICS_TOKEN>`; without that setting the
 * address does not exist (404). Labels are route patterns, methods and status classes only:
 * no ids, paths, accounts or query strings, so the number of series stays small.
 *
 * With API_PROCESSES above 1 each process counts its own requests and a scrape reaches one
 * of them; the `pid` label tells them apart. Queue depth comes from Postgres and is shared.
 */

/** Request duration buckets, in seconds. */
export const BUCKETS = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10] as const;
const MAX_SERIES = 400;

type Series = { count: number; sum: number; buckets: number[] };

/** Status as a class (2xx, 4xx…), so one noisy status code cannot add series. */
export function statusClass(status: number): string {
  return status >= 100 && status < 600 ? `${Math.floor(status / 100)}xx` : 'other';
}

/** The route pattern Express matched, or "unmatched": never the raw path, which holds ids. */
export function routeLabel(req: Pick<Request, 'route' | 'baseUrl'>): string {
  const path = req.route && typeof req.route.path === 'string' ? (req.baseUrl || '') + req.route.path : null;
  return path && path.length <= 120 ? path : 'unmatched';
}

const escape = (value: string) => value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
const labels = (pairs: Record<string, string>) => '{' + Object.entries(pairs).map(([k, v]) => `${k}="${escape(v)}"`).join(',') + '}';

export class Metrics {
  private readonly series = new Map<string, Series>();
  private dropped = 0;
  private readonly loop = monitorEventLoopDelay({ resolution: 20 });
  readonly started = Date.now();
  constructor(private readonly now: () => number = () => performance.now()) { this.loop.enable(); }

  observe(method: string, route: string, status: number, seconds: number) {
    const key = JSON.stringify([method, route, statusClass(status)]);
    let entry = this.series.get(key);
    if (!entry) {
      if (this.series.size >= MAX_SERIES) { this.dropped++; return; }
      this.series.set(key, entry = { count: 0, sum: 0, buckets: BUCKETS.map(() => 0) });
    }
    entry.count++; entry.sum += seconds;
    BUCKETS.forEach((limit, i) => { if (seconds <= limit) entry!.buckets[i]++; });
  }

  /** Middleware: times every request once it finishes. */
  middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      const started = this.now();
      res.on('finish', () => {
        if (req.originalUrl?.startsWith('/api/metrics')) return;
        this.observe(req.method, routeLabel(req), res.statusCode, (this.now() - started) / 1000);
      });
      next();
    };
  }

  /** Everything this process knows, plus `extra` lines (from the database), as Prometheus text. */
  render(extra: string[] = []): string {
    const out: string[] = [];
    const pid = String(process.pid);
    out.push('# HELP matlao_http_requests_total API requests by method, route pattern and status class.', '# TYPE matlao_http_requests_total counter');
    for (const [key, s] of this.series) {
      const [method, route, status] = JSON.parse(key) as string[];
      out.push(`matlao_http_requests_total${labels({ method, route, status, pid })} ${s.count}`);
    }
    out.push('# HELP matlao_http_request_duration_seconds API request duration.', '# TYPE matlao_http_request_duration_seconds histogram');
    for (const [key, s] of this.series) {
      const [method, route, status] = JSON.parse(key) as string[];
      BUCKETS.forEach((limit, i) => out.push(`matlao_http_request_duration_seconds_bucket${labels({ method, route, status, pid, le: String(limit) })} ${s.buckets[i]}`));
      out.push(`matlao_http_request_duration_seconds_bucket${labels({ method, route, status, pid, le: '+Inf' })} ${s.count}`);
      out.push(`matlao_http_request_duration_seconds_sum${labels({ method, route, status, pid })} ${s.sum.toFixed(6)}`);
      out.push(`matlao_http_request_duration_seconds_count${labels({ method, route, status, pid })} ${s.count}`);
    }
    out.push('# HELP matlao_metrics_series_dropped_total Request series not recorded because the series cap was reached.', '# TYPE matlao_metrics_series_dropped_total counter', `matlao_metrics_series_dropped_total${labels({ pid })} ${this.dropped}`);
    const memory = process.memoryUsage();
    out.push('# TYPE process_resident_memory_bytes gauge', `process_resident_memory_bytes${labels({ pid })} ${memory.rss}`);
    out.push('# TYPE nodejs_heap_used_bytes gauge', `nodejs_heap_used_bytes${labels({ pid })} ${memory.heapUsed}`);
    out.push('# HELP nodejs_eventloop_lag_p99_seconds 99th percentile event-loop delay since start.', '# TYPE nodejs_eventloop_lag_p99_seconds gauge',
      `nodejs_eventloop_lag_p99_seconds${labels({ pid })} ${(this.loop.percentile(99) / 1e9).toFixed(6)}`);
    out.push('# TYPE process_uptime_seconds gauge', `process_uptime_seconds${labels({ pid })} ${Math.round((Date.now() - this.started) / 1000)}`);
    out.push('# HELP matlao_build_info The running revision.', '# TYPE matlao_build_info gauge', `matlao_build_info${labels({ revision: revision() })} 1`);
    return [...out, ...extra].join('\n') + '\n';
  }
}

/** True when the header carries exactly the configured token (compared in constant time). */
export function bearerMatches(header: unknown, token: string): boolean {
  const value = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : '';
  const a = createHash('sha256').update(value).digest(), b = createHash('sha256').update(token).digest();
  return value.length > 0 && timingSafeEqual(a, b);
}

/** A metrics token is used only when it is long enough to be a real secret. */
export function metricsToken(value = process.env.MATLAO_METRICS_TOKEN): string | null {
  const token = value?.trim();
  return token && token.length >= 24 ? token : null;
}

type Query = (sql: string) => Promise<{ rows: Record<string, unknown>[] }>;

/** Job queue and database lines, read at scrape time. A failed read reports the database as down. */
export async function databaseLines(query: Query): Promise<string[]> {
  try {
    const { rows } = await query(`SELECT status, count(*)::int AS n,
        coalesce(extract(epoch FROM now() - min(available_at)) FILTER (WHERE status='pending' AND available_at <= now()), 0)::float AS oldest
      FROM jobs WHERE status IN ('pending','running','failed','blocked') GROUP BY status`);
    const counts = new Map(rows.map(r => [String(r.status), Number(r.n)]));
    const oldest = Math.max(0, ...rows.map(r => Number(r.oldest) || 0));
    return ['# TYPE matlao_database_up gauge', 'matlao_database_up 1',
      '# HELP matlao_jobs Background jobs by status.', '# TYPE matlao_jobs gauge',
      ...['pending', 'running', 'failed', 'blocked'].map(status => `matlao_jobs{status="${status}"} ${counts.get(status) ?? 0}`),
      '# HELP matlao_jobs_oldest_ready_seconds How long the oldest ready job has waited.', '# TYPE matlao_jobs_oldest_ready_seconds gauge',
      `matlao_jobs_oldest_ready_seconds ${Math.round(oldest)}`];
  } catch {
    return ['# TYPE matlao_database_up gauge', 'matlao_database_up 0'];
  }
}

/** GET /api/metrics: 404 when no token is configured, 401 for a wrong token, else the text. */
export function metricsHandler(metrics: Metrics, query: Query, token = metricsToken()) {
  return async (req: Request, res: Response) => {
    if (!token || req.method !== 'GET') { res.status(404).json({ error: 'not_found' }); return; }
    if (!bearerMatches(req.headers.authorization, token)) { res.status(401).json({ error: 'request_rejected' }); return; }
    const body = metrics.render(await databaseLines(query));
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(body);
  };
}
