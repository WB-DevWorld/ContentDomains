import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { Metrics, bearerMatches, databaseLines, metricsHandler, metricsToken, routeLabel, statusClass } from '../dist/metrics.js';
import { ErrorReporter, environmentName, frames, parseDsn } from '../dist/error-reporting.js';

// M-125 phase 1: Prometheus metrics and GlitchTip error reports.
const TOKEN = 'a'.repeat(32);

function response() {
  const out: { status?: number; headers: Record<string, string>; body?: unknown } = { headers: {} };
  const res: any = { status(code: number) { out.status = code; return res; }, setHeader(k: string, v: string) { out.headers[k] = v; }, send(body: string) { out.body = body; }, json(body: unknown) { out.body = body; } };
  return { res, out };
}

test('labels are route patterns and status classes, never raw paths', () => {
  assert.equal(statusClass(204), '2xx');
  assert.equal(statusClass(503), '5xx');
  assert.equal(routeLabel({ route: { path: '/posts/:id' }, baseUrl: '/api' } as any), '/api/posts/:id');
  assert.equal(routeLabel({ baseUrl: '' } as any), 'unmatched');
  const metrics = new Metrics();
  metrics.observe('GET', '/api/posts/:id', 200, 0.07);
  metrics.observe('GET', '/api/posts/:id', 201, 3);
  const text = metrics.render();
  assert.match(text, /matlao_http_requests_total\{method="GET",route="\/api\/posts\/:id",status="2xx",pid="\d+"\} 2/);
  assert.match(text, /le="0.1",?[^}]*\} 1/);
  assert.match(text, /le="\+Inf"[^}]*\} 2/);
  assert.match(text, /matlao_build_info\{revision="[^"]+"\} 1/);
  assert.match(text, /nodejs_eventloop_lag_p99_seconds/);
});

test('the series cap stops unbounded labels', () => {
  const metrics = new Metrics();
  for (let i = 0; i < 450; i++) metrics.observe('GET', '/r' + i, 200, 0.01);
  assert.match(metrics.render(), /matlao_metrics_series_dropped_total\{pid="\d+"\} 50/);
});

test('GET /api/metrics: 404 without a token setting, 401 with a wrong token, text with the right one', async () => {
  assert.equal(metricsToken('short'), null);
  assert.equal(metricsToken(TOKEN), TOKEN);
  assert.equal(bearerMatches('Bearer ' + TOKEN, TOKEN), true);
  assert.equal(bearerMatches('Bearer ' + TOKEN + 'x', TOKEN), false);
  assert.equal(bearerMatches(undefined, TOKEN), false);
  const query = async () => ({ rows: [{ status: 'pending', n: 4, oldest: 90.4 }, { status: 'failed', n: 1, oldest: 0 }] });
  const metrics = new Metrics();
  let r = response();
  await metricsHandler(metrics, query, null)({ method: 'GET', headers: {} } as any, r.res);
  assert.equal(r.out.status, 404);
  r = response();
  await metricsHandler(metrics, query, TOKEN)({ method: 'GET', headers: { authorization: 'Bearer nope' } } as any, r.res);
  assert.equal(r.out.status, 401);
  r = response();
  await metricsHandler(metrics, query, TOKEN)({ method: 'GET', headers: { authorization: 'Bearer ' + TOKEN } } as any, r.res);
  assert.equal(r.out.status, 200);
  assert.match(r.out.headers['Content-Type'], /text\/plain; version=0.0.4/);
  assert.match(String(r.out.body), /matlao_jobs\{status="pending"\} 4/);
  assert.match(String(r.out.body), /matlao_jobs\{status="running"\} 0/);
  assert.match(String(r.out.body), /matlao_jobs_oldest_ready_seconds 90/);
  assert.deepEqual(await databaseLines(async () => { throw new Error('down'); }), ['# TYPE matlao_database_up gauge', 'matlao_database_up 0']);
});

test('the database figures come from a real PostgreSQL, not only a pretend answer (M-217)', async () => {
  const pg = new PGlite();
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) await pg.exec(await readFile(new URL(file, migrations), 'utf8'));
  const query = async (sql: string) => ({ rows: (await pg.query(sql)).rows as any[] });
  assert.ok((await databaseLines(query)).includes('matlao_database_up 1'));
  await pg.exec(`INSERT INTO jobs(kind,payload,status,available_at) VALUES
    ('metrics_test','{}','pending',now()-interval '90 seconds'),
    ('metrics_test','{}','pending',now()+interval '1 hour'),
    ('metrics_test','{}','failed',now()-interval '1 day')`);
  const lines = await databaseLines(query);
  assert.ok(lines.includes('matlao_jobs{status="pending"} 2'), lines.join('\n'));
  assert.match(lines.at(-1)!, /^matlao_jobs_oldest_ready_seconds (90|91|92|93)$/);
  await pg.close();
});

test('a GlitchTip DSN is read safely', () => {
  assert.deepEqual(parseDsn('https://abc123@errors.example.com/4'), { storeUrl: 'https://errors.example.com/api/4/store/', key: 'abc123' });
  assert.deepEqual(parseDsn('http://abc@glitchtip:8000/2'), { storeUrl: 'http://glitchtip:8000/api/2/store/', key: 'abc' });
  for (const bad of [undefined, '', 'not a url', 'http://abc@errors.example.com/4', 'https://errors.example.com/4', 'https://a:b@errors.example.com/4', 'https://a@errors.example.com/x']) assert.equal(parseDsn(bad), null, String(bad));
  assert.equal(environmentName({ APP_ORIGIN: 'https://staging.matlao.com' }), 'staging');
  assert.equal(environmentName({ APP_ORIGIN: 'https://matlao.com' }), 'production');
  assert.equal(environmentName({ MATLAO_ENVIRONMENT: 'pilot', APP_ORIGIN: 'https://matlao.com' }), 'pilot');
});

test('error reports carry type, scrubbed message, stack and route, once a minute per place', async () => {
  const sent: { url: string; init: RequestInit }[] = [];
  let now = 1_000_000;
  const reporter = new ErrorReporter({ dsn: 'https://key1@errors.example.com/7', environment: 'staging', now: () => now, fetch: async (url, init) => { sent.push({ url, init }); return { ok: true, status: 200 }; } });
  const error = new TypeError('Failed for ama@example.com with token sk_live_abcdefghijklmnop');
  assert.equal(await reporter.capture(error, { source: 'api', route: '/api/posts/:id', method: 'GET', status: 500, requestId: 'req-12345678' }), true);
  assert.equal(await reporter.capture(error, { source: 'api', route: '/api/posts/:id', method: 'GET', status: 500 }), false, 'same place within a minute');
  now += 61_000;
  assert.equal(await reporter.capture(error, { source: 'api', route: '/api/posts/:id' }), true);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].url, 'https://errors.example.com/api/7/store/');
  assert.match(String((sent[0].init.headers as Record<string, string>)['X-Sentry-Auth']), /sentry_key=key1/);
  const event = JSON.parse(String(sent[0].init.body));
  assert.equal(event.environment, 'staging');
  assert.equal(event.exception.values[0].type, 'TypeError');
  assert.doesNotMatch(event.exception.values[0].value, /ama@example.com|sk_live/);
  assert.deepEqual(event.tags, { source: 'api', route: '/api/posts/:id', method: 'GET', status: '500', requestId: 'req-12345678' });
  assert.ok(event.exception.values[0].stacktrace.frames.length > 0);
  assert.equal(await new ErrorReporter({ dsn: '' }).capture(error, { source: 'worker' }), false, 'off without a DSN');
});

test('stack frames keep file and line, oldest first, without home paths', () => {
  const list = frames('Error: x\n    at inner (/srv/app/apps/api/dist/a.js:10:5)\n    at outer (/srv/app/node_modules/x/b.js:2:1)');
  assert.deepEqual(list.map(f => [f.function, f.filename, f.lineno, f.in_app]), [['outer', 'node_modules/x/b.js', 2, false], ['inner', 'apps/api/dist/a.js', 10, true]]);
});

test('browser errors are passed on with the page pattern only, at most 30 a minute', async () => {
  const { clientErrors, pagePattern, CLIENT_ERRORS_PER_MINUTE } = await import('../dist/error-reporting.js');
  assert.equal(pagePattern('/post/11111111-1111-4111-8111-111111111111/?x=ama@example.com'), '/post/:id/');
  assert.equal(pagePattern('https://staging.matlao.com/profile/42'), '/profile/:n');
  const captured: { error: Error; context: any }[] = [];
  let now = 0;
  const handler = clientErrors({ enabled: true, capture: async (error: Error, context: any) => { captured.push({ error, context }); return true; } } as any, () => now);
  const statuses: number[] = [];
  const res = { status(code: number) { statuses.push(code); return { end() {} }; } };
  handler({ body: { type: 'TypeError', message: 'x is undefined', page: '/post/11111111-1111-4111-8111-111111111111/', stack: 'TypeError: x\n    at render (https://staging.matlao.com/_next/static/chunks/a.js:1:200)\nsecret line' } }, res);
  assert.equal(captured.length, 1);
  assert.equal(captured[0].error.name, 'TypeError');
  assert.deepEqual(captured[0].context, { source: 'web', route: '/post/:id/' });
  assert.doesNotMatch(captured[0].error.stack!, /secret line/);
  assert.deepEqual(frames(captured[0].error.stack).map(f => f.filename), ['/_next/static/chunks/a.js']);
  handler({ body: { type: '<script>', message: 'm', page: '/' } }, res);
  assert.equal(captured[1].error.name, 'Error');
  for (let i = 0; i < 40; i++) handler({ body: { message: 'm' + i } }, res);
  assert.equal(captured.length, CLIENT_ERRORS_PER_MINUTE);
  now += 60_000;
  handler({ body: { message: 'later' } }, res);
  assert.equal(captured.length, CLIENT_ERRORS_PER_MINUTE + 1);
  handler({ body: 'nonsense' }, res);
  assert.ok(statuses.every(code => code === 204));
});
