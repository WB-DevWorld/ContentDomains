import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SafeErrorFilter } from '../dist/errors.js';
import { Alerts, CSP_REPORTS_PER_MINUTE, alertWebhookUrl, blockedSource, cspReport, requestContext, requestIdFrom, scrub } from '../dist/observability.js';
import { UnusableMedia } from '../dist/media-policy.js';
import { blameFile, failJob, reportWorkerCrash } from '../dist/worker.js';

type Sent = { url: string; init: RequestInit };
function recordingFetch(status = 200) {
  const sent: Sent[] = [];
  return { sent, fetch: async (url: string, init: RequestInit) => { sent.push({ url, init }); return { ok: status < 300, status }; } };
}

test('an incoming request id is kept only when it is a safe shape', () => {
  assert.equal(requestIdFrom('abcd-1234-EFGH'), 'abcd-1234-EFGH');
  for (const bad of ['short', 'has space in it', 'semi;colon-1234', '<script>alert(1)</script>', 'x'.repeat(65), '', undefined, 42]) {
    const id = requestIdFrom(bad);
    assert.notEqual(id, bad);
    assert.match(id, /^[0-9a-f-]{36}$/);
  }
  assert.equal(requestIdFrom(['first-id-123', 'second-id-456']), 'first-id-123');
});

test('scrub removes emails, tokens and query strings and shortens the text', () => {
  const out = scrub('lookup for jane.doe+x@example.com failed with Bearer abc.def-ghi at /api/x?token=secret&a=1 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig sk-live_abcdefghijkl');
  assert.ok(!out.includes('jane.doe') && !out.includes('example.com'));
  assert.ok(!out.includes('abc.def-ghi'));
  assert.ok(!out.includes('secret'));
  assert.ok(!out.includes('eyJhbGci'));
  assert.ok(!out.includes('abcdefghijkl'));
  assert.equal(scrub('Why? Because.'), 'Why? Because.');
  assert.equal(scrub('a'.repeat(30), 10).length, 10);
  assert.equal(scrub('line one\nline two'), 'line one line two');
});

test('the alert webhook must be https with no credentials', () => {
  assert.equal(alertWebhookUrl(undefined), null);
  assert.equal(alertWebhookUrl(''), null);
  assert.equal(alertWebhookUrl('http://hooks.example.test/x'), null);
  assert.equal(alertWebhookUrl('https://user:pass@hooks.example.test/x'), null);
  assert.equal(alertWebhookUrl('not a url'), null);
  assert.equal(alertWebhookUrl(' https://hooks.example.test/services/x '), 'https://hooks.example.test/services/x');
});

test('alerts are off when unset, de-duplicated per key for ten minutes and never throw', async () => {
  const off = recordingFetch();
  assert.equal(await new Alerts({ url: null, fetch: off.fetch }).send('k', 'hello'), false);
  assert.equal(off.sent.length, 0);

  let now = 1_000_000;
  const hook = recordingFetch();
  const alerts = new Alerts({ url: 'https://hooks.example.test/x', fetch: hook.fetch, now: () => now });
  assert.equal(await alerts.send('api:500:GET /api/a', 'first'), true);
  assert.equal(await alerts.send('api:500:GET /api/a', 'again'), false);
  assert.equal(await alerts.send('api:500:GET /api/a', 'again'), false);
  assert.equal(await alerts.send('api:500:GET /api/b', 'other key'), true);
  now += 10 * 60 * 1000;
  assert.equal(await alerts.send('api:500:GET /api/a', 'later'), true);
  assert.equal(hook.sent.length, 3);
  const body = JSON.parse(String(hook.sent[2].init.body));
  assert.equal(body.text, 'later (2 more since the last alert)');
  assert.equal(body.content, body.text);
  assert.equal((hook.sent[0].init.headers as Record<string, string>)['Content-Type'], 'application/json');

  const failing = new Alerts({ url: 'https://hooks.example.test/x', fetch: async () => { throw new Error('network down'); } });
  assert.equal(await failing.send('k', 'x'), false);
  const refused = new Alerts({ url: 'https://hooks.example.test/x', fetch: recordingFetch(500).fetch });
  assert.equal(await refused.send('k', 'x'), false);

  // A webhook that never answers is abandoned after the timeout.
  const hanging = new Alerts({ url: 'https://hooks.example.test/x', timeoutMs: 50, fetch: (_url, init) => new Promise((_resolve, reject) => {
    init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
  }) });
  const started = Date.now();
  assert.equal(await hanging.send('k', 'x'), false);
  assert.ok(Date.now() - started < 2000);

  const ntfy = recordingFetch();
  await new Alerts({ url: 'https://ntfy.sh/matlao-test', fetch: ntfy.fetch }).send('k', 'plain text please');
  assert.equal(ntfy.sent[0].init.body, 'plain text please');
});

test('API: request ids on every response, a reference on 5xx, one safe log line and one alert', async t => {
  class Probe {
    boom() { throw new Error('database said no for jane@example.com'); }
    down() { throw new ServiceUnavailableException('Storage is unavailable.'); }
    bad() { throw new BadRequestException('Choose a collection.'); }
    ok() { return { ok: true }; }
    async slow() { await new Promise(resolve => setTimeout(resolve, 60)); return { ok: true }; }
  }
  Controller('probe')(Probe);
  for (const [name, path] of [['boom', 'boom/:id'], ['down', 'down'], ['bad', 'bad'], ['ok', 'ok'], ['slow', 'slow']] as const)
    Get(path)(Probe.prototype, name, Object.getOwnPropertyDescriptor(Probe.prototype, name)!);
  class ProbeModule {}
  Module({ controllers: [Probe] })(ProbeModule);

  const logs: Record<string, unknown>[] = [];
  const hook = recordingFetch();
  const alerts = new Alerts({ url: 'https://hooks.example.test/x', fetch: hook.fetch });
  const app = await NestFactory.create(ProbeModule, { logger: false });
  app.setGlobalPrefix('api');
  app.use(requestContext({ log: fields => logs.push(fields), slowMs: 50 }));
  app.useGlobalFilters(new SafeErrorFilter({ log: fields => logs.push(fields), alerts }));
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const base = await app.getUrl();

  const failed = await fetch(base + '/api/probe/boom/pathvalueqz?email=jane@example.com&token=abc', { headers: { 'X-Request-Id': 'support-ref-0001' } });
  assert.equal(failed.status, 500);
  assert.equal(failed.headers.get('x-request-id'), 'support-ref-0001');
  assert.deepEqual(await failed.json(), { error: 'temporarily_unavailable', message: 'Please try again shortly.', reference: 'support-ref-0001' });

  const line = logs.find(entry => entry.event === 'request_failed')!;
  assert.equal(line.level, 'error');
  assert.equal(line.requestId, 'support-ref-0001');
  assert.equal(line.method, 'GET');
  assert.equal(line.route, '/api/probe/boom/:id');
  assert.equal(line.status, 500);
  assert.equal(line.error, 'Error');
  assert.ok(typeof line.revision === 'string');
  const serialized = JSON.stringify(logs);
  assert.ok(!serialized.includes('jane') && !serialized.includes('token=') && !serialized.includes('pathvalueqz'), serialized);

  // An unsafe incoming id is replaced, and the reference matches the header.
  const second = await fetch(base + '/api/probe/boom/7', { headers: { 'X-Request-Id': 'bad id; drop' } });
  const reference = second.headers.get('x-request-id')!;
  assert.match(reference, /^[0-9a-f-]{36}$/);
  assert.equal((await second.json()).reference, reference);

  const unavailable = await fetch(base + '/api/probe/down');
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).reference, unavailable.headers.get('x-request-id'));

  // 4xx keeps its exact shape and gets no reference or log line.
  const rejected = await fetch(base + '/api/probe/bad');
  assert.equal(rejected.status, 400);
  assert.deepEqual(await rejected.json(), { error: 'request_rejected', message: 'Choose a collection.' });
  assert.ok(rejected.headers.get('x-request-id'));
  assert.equal(logs.filter(entry => entry.event === 'request_failed').length, 3);

  const fine = await fetch(base + '/api/probe/ok');
  assert.equal(fine.status, 200);
  assert.ok(fine.headers.get('x-request-id'));

  await (await fetch(base + '/api/probe/slow?q=private')).json();
  await new Promise(resolve => setTimeout(resolve, 20));
  const slow = logs.find(entry => entry.event === 'slow_request' && entry.route === '/api/probe/slow');
  assert.ok(slow && (slow.durationMs as number) >= 50 && slow.status === 200, JSON.stringify(logs));
  assert.ok(!JSON.stringify(slow).includes('private'));

  // Two 500s on the same route alert once; the 503 route alerts separately.
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(hook.sent.length, 2);
  const text = JSON.parse(String(hook.sent[0].init.body)).text as string;
  assert.match(text, /Matlao API 500 on GET \/api\/probe\/boom\/:id/);
  assert.match(text, /support-ref-0001/);
  assert.ok(!text.includes('jane'));
});

test('worker: failures and permanent failures are logged as JSON; only permanent ones alert', async () => {
  const database = {
    query: async () => ({ rows: [], rowCount: 0 }),
    transaction: async (fn: (client: any) => Promise<unknown>) => fn({
      query: async (sql: string) => sql.trim().startsWith('SELECT') ? { rows: [{ id: 'job' }], rowCount: 1 } : { rows: [], rowCount: 1 },
    }),
  };
  const logs: Record<string, unknown>[] = [];
  const hook = recordingFetch();
  const alerts = new Alerts({ url: 'https://hooks.example.test/x', fetch: hook.fetch });
  const job = (attempts: number) => ({ id: '11111111-2222-3333-4444-555555555555', kind: 'process-media', payload: { assetId: 'a' }, attempts, lease_token: 'l' });

  await failJob(database as any, job(1), new Error('timeout reading object for jane@example.com'), { log: fields => logs.push(fields), alerts });
  assert.equal(logs[0].event, 'job_failed');
  assert.equal(logs[0].level, 'warn');
  assert.equal(logs[0].kind, 'process-media');
  assert.equal(logs[0].attempts, 1);
  assert.equal(logs[0].jobId, job(1).id);
  assert.ok(!String(logs[0].message).includes('jane'));
  assert.equal(hook.sent.length, 0);

  await failJob(database as any, job(3), new Error('still failing'), { log: fields => logs.push(fields), alerts });
  assert.equal(logs[1].event, 'job_failed_permanently');
  assert.equal(logs[1].level, 'error');
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(hook.sent.length, 1);
  assert.match(JSON.parse(String(hook.sent[0].init.body)).text, /process-media job failed permanently after 3 attempts/);

  await reportWorkerCrash(new TypeError('boom'), { log: fields => logs.push(fields), alerts });
  assert.equal(logs[2].event, 'worker_crashed');
  assert.equal(logs[2].error, 'TypeError');
  assert.equal(hook.sent.length, 2);
});

test('one refused file alerts nobody, several within an hour send one alert (M-172)', async () => {
  let refused = 0;
  const database = {
    query: async (sql: string) => /count\(\*\)/.test(sql) ? { rows: [{ n: refused }], rowCount: 1 } : { rows: [], rowCount: 0 },
    transaction: async (fn: (client: any) => Promise<unknown>) => fn({
      query: async (sql: string) => {
        if (/UPDATE jobs SET status=\$2/.test(sql)) refused++;
        return sql.trim().startsWith('SELECT') ? { rows: [{ id: 'job' }], rowCount: 1 } : { rows: [], rowCount: 1 };
      },
    }),
  };
  let clock = 0;
  const logs: Record<string, unknown>[] = [], reported: unknown[] = [];
  const hook = recordingFetch();
  const observe = { log: (fields: Record<string, unknown>) => logs.push(fields), alerts: new Alerts({ url: 'https://hooks.example.test/x', fetch: hook.fetch, now: () => clock }), reporter: { capture: async (error: unknown) => { reported.push(error); return true; } } };
  const job = { id: '11111111-2222-3333-4444-555555555555', kind: 'process-media', payload: { assetId: 'a' }, attempts: 3, lease_token: 'l' };
  const refuse = async () => {
    await failJob(database as any, job, new UnusableMedia('Media duration is outside the accepted limit.'), observe as any);
    await new Promise(resolve => setTimeout(resolve, 10));
  };

  await refuse();
  await refuse();
  assert.equal(hook.sent.length, 0);
  assert.deepEqual([logs[0].event, logs[0].level, logs[0].category], ['job_failed_permanently', 'warn', 'file_refused']);
  await refuse();
  assert.equal(hook.sent.length, 1);
  const text = JSON.parse(String(hook.sent[0].init.body)).text;
  assert.match(text, /refused 3 uploaded files in the last hour/);
  assert.match(text, /Last reason: Media duration is outside the accepted limit\. Job 11111111-2222-3333-4444-555555555555, revision/);
  clock += 30 * 60_000;
  await refuse();
  assert.equal(hook.sent.length, 1, 'at most one an hour');
  clock += 31 * 60_000;
  await refuse();
  assert.equal(hook.sent.length, 2);
  assert.equal(reported.length, 0, 'a refused file is not an error of ours');
});

test('a file that cannot be read or decoded is refused; a check that could not run is not', () => {
  const ended = (code: unknown, killed = false) => Object.assign(new Error('Command failed'), { code, killed });
  assert.throws(() => blameFile(1)(ended(1)), UnusableMedia);
  assert.throws(() => blameFile(69)(ended(69)), UnusableMedia);
  for (const exit of [1, 69] as const) for (const ours of [ended('ENOENT'), ended(null, true), ended(127), ended(254)])
    assert.throws(() => blameFile(exit)(ours), (error: unknown) => error === ours);
});

test('security-policy reports are logged by directive, origin and page only, and capped each minute', () => {
  const lines: any[] = [];
  let clock = 0;
  const handle = cspReport({ log: fields => lines.push(fields), now: () => clock });
  const res = () => { const r: any = { code: 0, status(code: number) { r.code = code; return r; }, end() { return r; } }; return r; };
  const report = { 'csp-report': { 'document-uri': 'https://staging.matlao.com/shop/?q=braids&key=secret', 'effective-directive': 'img-src', 'blocked-uri': 'https://i0.wp.com/headless.example/wp-content/a.jpg?token=abc', 'script-sample': 'alert(1)' } };
  const first = res();
  handle({ body: report } as any, first);
  assert.equal(first.code, 204);
  assert.deepEqual({ ...lines[0], time: undefined, revision: undefined }, { time: undefined, level: 'warn', event: 'csp_violation', directive: 'img-src', blocked: 'https://i0.wp.com', page: '/shop/', revision: undefined });
  assert.ok(!JSON.stringify(lines).includes('secret') && !JSON.stringify(lines).includes('alert(1)'));
  for (let i = 0; i < CSP_REPORTS_PER_MINUTE + 5; i++) handle({ body: report } as any, res());
  assert.equal(lines.length, CSP_REPORTS_PER_MINUTE);
  clock += 60_000;
  handle({ body: report } as any, res());
  assert.equal(lines.length, CSP_REPORTS_PER_MINUTE + 1);
  handle({ body: 'not a report' } as any, res());
  assert.equal(lines.length, CSP_REPORTS_PER_MINUTE + 1);
  // M-175: a readable address holds a title or a name; only the kind of page is kept.
  clock += 60_000;
  for (const path of ['looks/my-wedding-look-0123456789abcdefghijklmno/', 'people/ama-mensah-0123456789abcdefghijklmno/', 'people/']) handle({ body: { 'csp-report': { 'document-uri': 'https://matlao.com/' + path, 'effective-directive': 'img-src', 'blocked-uri': 'inline' } } } as any, res());
  assert.deepEqual(lines.slice(-3).map(line => line.page), ['/post/', '/profile/', '/people/']);
  assert.equal(blockedSource('inline'), 'inline');
  assert.equal(blockedSource('data:image/png;base64,AAAA'), 'data');
  assert.equal(blockedSource(42), 'unknown');
});
