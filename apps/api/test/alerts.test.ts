import 'reflect-metadata';
import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { AlertsService } from '../dist/alerts/alerts.module.js';
import { alertRelay, loadChannels, parseChannels, storedChannels, tell, whoIsTold } from '../dist/alerts/channels.js';
import { findFaults, reported, signal, signalFault, watchRound, watchState } from '../dist/alerts/watch.js';
import { lookAt, neighbourOf } from '../dist/alerts/neighbour.js';
import { Alerts } from '../dist/observability.js';

// M-172: hearing about failures (migration 0132).
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const service = new AlertsService(database, {});
const admin = { identityId: randomUUID(), accountId: randomUUID() };
const moderator = { identityId: randomUUID(), accountId: randomUUID() };
const TOPIC = 'matlao-alerts-3f9a1c77e2';

before(async () => {
  process.env.APP_ORIGIN = 'https://staging.matlao.com';
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const [index, account] of [admin, moderator].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan,country) VALUES($1,'personal',$2,'Free','GH')", [account.accountId, `Staff ${index}`]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, `Staff ${index}`, `staff${index}@example.test`]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin'),($2,'moderator')", [admin.identityId, moderator.identityId]);
});
beforeEach(async () => {
  await adminEmail('staff0@example.test');
  await pg.exec("DELETE FROM ops_signals; DELETE FROM ops_faults; DELETE FROM jobs; DELETE FROM platform_settings WHERE key='alert_channels';");
});

/** Records what was sent; `up` can be switched off to act as a channel that does not answer. */
function outbox() {
  const box = { up: true, site: well as Record<string, unknown>, mails: [] as { to: string; subject: string; text: string }[], posts: [] as { url: string; body: string; title?: string }[] };
  return Object.assign(box, { options: {
    webhook: null,
    mail: async (message: any) => { if (!box.up) throw new Error('mail is down'); box.mails.push(message); },
    fetch: async (url: string, init: any) => {
      if (url.startsWith('https://matlao.com/')) return site(box.site)(url);
      if (!box.up) throw new Error('network down'); box.posts.push({ url, body: init.body, title: init.headers.Title }); return { ok: true, status: 200 }; },
  } });
}
/** The other site: what its two health addresses answer. A number is a status without an answer. */
const well = { ready: { status: 'ready' }, watch: { status: 'ok', unheard: false } };
const site = (answers: Record<string, unknown>) => async (url: string): Promise<any> => {
  const found = answers[url.split('/').pop()!];
  if (found === 0) throw new Error('no answer');
  return typeof found === 'number' ? { status: found, json: async () => { throw new Error('not json'); } } : { status: 200, json: async () => found };
};
/** The next round may run at once, as if a minute had passed. */
const minutePasses = () => sql.query("UPDATE ops_signals SET heard_at=heard_at-interval '1 minute' WHERE name='watch'");
/** Nobody can be told: nobody is named, and the only admin has no email address. */
const adminEmail = (email: string | null) => sql.query('UPDATE identities SET email=$2 WHERE id=$1', [admin.identityId, email]);
const listen = (emails = ['ops@example.test'], phoneTopic: string | null = null) => service.setChannels(admin, { emails, phoneTopic });

test('channels are checked: real addresses, and a phone topic nobody can guess', () => {
  assert.deepEqual(parseChannels({ emails: [' Ops@Example.test ', 'ops@example.test', ''], phoneTopic: TOPIC }), { emails: ['ops@example.test'], phoneTopic: TOPIC });
  assert.deepEqual(parseChannels({ emails: [] }), { emails: [], phoneTopic: null });
  assert.match(parseChannels({ emails: ['nope'] }) as string, /Check this email/);
  assert.match(parseChannels({ emails: ['a@b.co\r\nBcc: x@y.zz'] }) as string, /Check this email/);
  assert.match(parseChannels({ emails: Array.from({ length: 6 }, (_, i) => `a${i}@example.test`) }) as string, /at most 5/);
  assert.match(parseChannels({ emails: [], phoneTopic: 'matlao' }) as string, /20 to 64/);
  assert.match(parseChannels({ emails: [], phoneTopic: '../../other/topic/name/x' }) as string, /20 to 64/);
  assert.match(parseChannels(null) as string, /list/);
  assert.deepEqual(storedChannels({ emails: ['bad', 'ok@example.test'], phoneTopic: 5 }), { emails: ['ok@example.test'], phoneTopic: null });
});

test('only an admin sees or changes who is told, and the audit record names no address', async () => {
  await assert.rejects(service.overview(moderator), /admin role/);
  await assert.rejects(service.setChannels(moderator, { emails: ['x@example.test'] }), /admin role/);
  await assert.rejects(service.test(moderator), /admin role/);
  assert.deepEqual(await loadChannels(database), { emails: [], phoneTopic: null }, 'a refused change was kept');
  await listen(['ops@example.test'], TOPIC);
  assert.deepEqual((await service.overview(admin)).channels, { emails: ['ops@example.test'], phoneTopic: TOPIC });
  const audit = await sql.query("SELECT metadata FROM audit_events WHERE action='admin.alert_channels' ORDER BY created_at DESC LIMIT 1");
  assert.deepEqual(audit.rows[0].metadata, { emails: 1, phone: true });
});

test('a part that failed or went quiet is a fault; one missed payment check is not', () => {
  const now = Date.parse('2026-12-25T12:00:00Z');
  const row = (change: object) => ({ name: 'worker', state: 'ok', detail: '', expect_minutes: 3, failures: 0, heard_at: new Date(now - 60_000), ok_at: null, ...change }) as any;
  assert.equal(signalFault(row({}), now), null);
  assert.match(signalFault(row({ heard_at: new Date(now - 3 * 60_000) }), now)!, /worker.*not been heard for 3 minutes/);
  assert.match(signalFault(row({ name: 'backup', expect_minutes: 480, heard_at: new Date(now - 9 * 3_600_000) }), now)!, /backup has not been heard for 9 hours/);
  assert.equal(signalFault(row({ name: 'release', expect_minutes: null, heard_at: new Date(0) }), now), null, 'nobody expects a release every day');
  assert.match(signalFault(row({ name: 'backup', state: 'failed', failures: 1, detail: 'exit 1' }), now)!, /backup failed: exit 1\./);
  assert.equal(signalFault(row({ name: 'money:shop', state: 'failed', failures: 1 }), now), null);
  assert.match(signalFault(row({ name: 'erase-text', state: 'failed', failures: 2 }), now)!, /erasing of deleted text/);
  assert.match(signalFault(row({ name: 'money:shop', state: 'failed', failures: 2 }), now)!, /shop payments failed 2 times in a row/);
});

test('a fault is told once, repeated only when it grows or a day passes, and closed with a message', async () => {
  await listen(['ops@example.test'], TOPIC);
  const box = outbox();
  await signal(database, 'backup', 'failed', { detail: 'exit 1', expectMinutes: 480 });
  assert.deepEqual(await watchRound(database, box.options), { faults: 1, told: 1 });
  assert.equal(box.mails.length, 1);
  assert.equal(box.mails[0].subject, 'staging.matlao.com needs attention');
  assert.match(box.mails[0].text, /The database backup failed: exit 1\./);
  assert.equal(box.posts[0].url, `https://ntfy.sh/${TOPIC}`);
  assert.equal(box.posts[0].title, 'staging.matlao.com needs attention');

  assert.equal(await watchRound(database, box.options), null, 'a second process must not repeat the round');
  await minutePasses();
  assert.deepEqual(await watchRound(database, box.options), { faults: 1, told: 0 });
  assert.equal(box.mails.length, 1);
  await sql.query("UPDATE ops_faults SET told_at=told_at-interval '25 hours'");
  await minutePasses(); await watchRound(database, box.options);
  assert.equal(box.mails.length, 2, 'a fault that lasts is told again after a day');

  await signal(database, 'backup', 'ok', { expectMinutes: 480 });
  await minutePasses(); await watchRound(database, box.options);
  assert.match(box.mails[2].subject, /: over$/);
  assert.match(box.mails[2].text, /No longer the case: The database backup failed/);
  await minutePasses(); await watchRound(database, box.options);
  assert.equal(box.mails.length, 3);

  await signal(database, 'backup', 'failed', { expectMinutes: 480 });
  await minutePasses(); await watchRound(database, box.options);
  assert.equal(box.mails.length, 4, 'the same fault coming back is new');
});

test('news that reached nobody is sent again, and the outside check can see it', async () => {
  await adminEmail(null);
  const box = outbox();
  await signal(database, 'worker', 'failed');
  assert.deepEqual(await watchState(database), { status: 'not_watching', unheard: false });
  assert.deepEqual(await watchRound(database, box.options), { faults: 1, told: 0 }, 'nobody is named yet');
  assert.deepEqual(await watchState(database), { status: 'attention', unheard: false });
  await sql.query("UPDATE ops_faults SET opened_at=opened_at-interval '6 minutes'");
  assert.deepEqual(await watchState(database), { status: 'attention', unheard: true });
  await listen();
  box.up = false;
  await minutePasses(); await watchRound(database, box.options);
  assert.equal((await watchState(database)).unheard, true);
  box.up = true;
  await minutePasses(); await watchRound(database, box.options);
  assert.equal(box.mails.length, 1);
  assert.deepEqual(await watchState(database), { status: 'attention', unheard: false });
  await sql.query("UPDATE ops_signals SET ok_at=now()-interval '6 minutes' WHERE name='watch'");
  assert.equal((await watchState(database)).status, 'not_watching');
});

test('a watch whose rounds break is not watching, though it keeps trying', async () => {
  const broken: any = { query: (text: string, params?: unknown[]) => /billing_invoices/.test(text) ? Promise.reject(new Error('no such table')) : database.query(text, params) };
  await assert.rejects(watchRound(broken, outbox().options), /no such table/);
  assert.equal((await watchState(database)).status, 'not_watching');
});

test('an address that does not work is itself a fault, told by the one that does', async () => {
  await listen(['ops@example.test'], TOPIC);
  const box = outbox();
  const half = { ...box.options, mail: async () => { throw new Error('refused'); } };
  await signal(database, 'backup', 'failed');
  await watchRound(database, half);
  await minutePasses(); await watchRound(database, half);
  assert.match(box.posts[1].body, /Telling everyone who is named failed: 1 of 2 addresses or phones/);
  await minutePasses(); await watchRound(database, half);
  assert.equal(box.posts.length, 2, 'told once');
});

test('a fault nobody was told about closes quietly', async () => {
  await adminEmail(null);
  const box = outbox();
  await signal(database, 'worker', 'failed');
  await watchRound(database, box.options);
  await signal(database, 'worker', 'ok');
  await listen(); await minutePasses(); await watchRound(database, box.options);
  assert.equal(box.mails.length, 0);
  assert.equal((await sql.query('SELECT 1 FROM ops_faults')).rows.length, 0);
});

test('background work that stands still and payments that need a person are faults, and a rise is told', async () => {
  await sql.query("INSERT INTO jobs(id,kind,payload,status,available_at) VALUES($1,'process-media','{}','pending',now()-interval '25 minutes')", [randomUUID()]);
  await sql.query("INSERT INTO jobs(id,kind,payload,status,available_at) VALUES($1,'write-article','{}','pending',now()+interval '1 hour')", [randomUUID()]);
  const topUp = () => sql.query("INSERT INTO wallet_topups(id,account_id,amount_minor,currency,status,terms_accepted_at) VALUES($1,$2,500,'GHS','needs_review',now())", [randomUUID(), admin.accountId]);
  await topUp();
  const faults = await findFaults(database);
  assert.deepEqual(faults.map((fault: any) => fault.key), ['jobs:waiting', 'payments:wallet']);
  assert.match(faults[0].message, /1 job waits, the oldest for 25 minutes/);
  assert.match(faults[1].message, /1 wallet top-up could not be matched and needs a person/);
  const box = outbox();
  await listen(); await watchRound(database, box.options);
  await topUp(); await minutePasses(); await watchRound(database, box.options);
  assert.equal(box.mails.length, 2);
  assert.match(box.mails[1].text, /^2 wallet top-ups could not be matched and need a person/);
  await sql.query('DELETE FROM wallet_topups');
});

test('a check that throws is recorded, and works again without a trace of the error text', async () => {
  let notes = 0;
  await reported(database, 'money:wallet', async () => { throw new TypeError('secret ama@example.test'); }, () => { notes++; });
  const row = (await sql.query("SELECT state,detail,failures FROM ops_signals WHERE name='money:wallet'")).rows[0];
  assert.deepEqual([row.state, row.detail, row.failures, notes], ['failed', 'TypeError', 1, 1]);
  await reported(database, 'money:wallet', async () => 1, () => { notes++; });
  assert.equal((await sql.query("SELECT failures FROM ops_signals WHERE name='money:wallet'")).rows[0].failures, 0);
  assert.equal(notes, 1);
  await assert.doesNotReject(signal({ query: async () => { throw new Error('database down'); } } as any, 'worker', 'ok'));
});

test('the test alert goes the whole way and ends by itself', async () => {
  await adminEmail(null);
  await assert.rejects(service.test(admin), /Save an email address or a phone topic first/);
  await listen();
  await service.test(admin);
  const box = outbox();
  await watchRound(database, box.options);
  assert.match(box.mails[0].text, /This is a test alert/);
  await minutePasses(); await watchRound(database, box.options);
  assert.match(box.mails[1].subject, /over/);
  assert.equal((await findFaults(database)).length, 0);
});

test('one broken channel does not stop the others', async () => {
  const mails: any[] = [];
  const result = await tell({ emails: ['a@example.test'], phoneTopic: TOPIC }, 'Title', 'Line <one>\nLine two', {
    webhook: 'https://hooks.example.test/x', mail: async (message: any) => { mails.push(message); },
    fetch: async (url: string) => ({ ok: !url.includes('ntfy'), status: 500 }) });
  assert.deepEqual(result, { told: 2, failed: 1 });
  assert.equal(mails[0].html, '<p>Line &lt;one&gt;<br>Line two</p>');
  assert.deepEqual(await tell({ emails: ['a@example.test'], phoneTopic: null }, 'T', 'm', { webhook: null, mail: null }), { told: 0, failed: 1 });
});

test('5xx and failed-job alerts reach the same people, at most so many an hour', async () => {
  await listen();
  const box = outbox();
  let now = 0;
  const alerts = new Alerts({ url: null, relay: alertRelay(database, { ...box.options, now: () => now, perHour: 2 }) });
  assert.equal(await alerts.send('a', 'first'), true);
  assert.equal(await alerts.send('a', 'first again'), false, 'the same kind waits ten minutes');
  assert.equal(await alerts.send('b', 'second'), true);
  assert.equal(await alerts.send('c', 'third'), false);
  now = 3_600_000;
  assert.equal(await alerts.send('d', 'next hour'), true);
  assert.deepEqual(box.mails.map((mail) => mail.text), ['first', 'second', 'next hour']);
});

test('matlao.com and staging look at each other, and nothing else looks at anyone', () => {
  assert.deepEqual(neighbourOf('https://staging.matlao.com'), { signal: 'site:live', origin: 'https://matlao.com' });
  assert.deepEqual(neighbourOf('https://matlao.com/'), { signal: 'site:staging', origin: 'https://staging.matlao.com' });
  for (const other of ['http://localhost:3000', 'https://practice.invalid', 'https://matlao.com.example.test', '']) assert.equal(neighbourOf(other), null);
});

test('a look says what is wrong over there, and never that a site is down when only the look was refused', async () => {
  const live = neighbourOf('https://staging.matlao.com')!;
  for (const [answers, said] of [
    [{}, null], [{ watch: { status: 'attention', unheard: false } }, null], [{ watch: 404 }, null],
    [{ ready: 0 }, /does not answer/], [{ ready: 502 }, /not ready \(502\)/], [{ ready: { status: 'starting' } }, /not ready/],
    [{ ready: 403 }, /refuses this look \(403\), so it may be up/], [{ watch: 500 }, /cannot be read/],
    [{ watch: { status: 'not_watching', unheard: false } }, /watch has stopped/], [{ watch: { status: 'attention', unheard: true } }, /reached nobody/],
  ] as [Record<string, unknown>, RegExp | null][]) {
    const found = await lookAt(live, site({ ...well, ...answers }));
    if (said) assert.match(found ?? '', said); else assert.equal(found, null, JSON.stringify(answers));
  }
});

test('a release over there is not told; a site that stays down is told by the fourth look, and again when it is back', async () => {
  await listen();
  const box = outbox();
  box.site = { ...well, ready: 0 };
  for (let look = 1; look <= 3; look++) { await minutePasses(); await watchRound(database, box.options); }
  assert.equal(box.mails.length, 0, 'told during a release');
  await minutePasses(); await watchRound(database, box.options);
  assert.equal(box.mails.length, 1);
  assert.match(box.mails[0].text, /^matlao\.com, looked at every minute from staging, failed 4 times in a row: it does not answer\.$/);
  box.site = well;
  await minutePasses(); await watchRound(database, box.options);
  assert.equal(box.mails.length, 2);
  assert.match(box.mails[1].text, /^No longer the case: matlao\.com/);
});

test('a fault of the other site does not count as unheard, or two unheard sites would never be well again', async () => {
  await sql.query("INSERT INTO ops_signals(name,state,ok_at) VALUES('watch','ok',now())");
  await sql.query("INSERT INTO ops_faults(key,message,level,opened_at) VALUES('signal:site:live','x',1,now()-interval '1 hour')");
  assert.deepEqual(await watchState(database), { status: 'attention', unheard: false });
  await sql.query("INSERT INTO ops_faults(key,message,level,opened_at) VALUES('signal:backup','x',1,now()-interval '1 hour')");
  assert.deepEqual(await watchState(database), { status: 'attention', unheard: true });
});

test('while nobody is named, the admins are told at their own address; a named person replaces them', async () => {
  assert.deepEqual(await whoIsTold(database, null), { emails: ['staff0@example.test'], phoneTopic: null }, 'a moderator or nobody was chosen');
  assert.deepEqual((await whoIsTold(database, 'https://hook.example.test')).emails, [], 'the server names its own address');
  const page = await service.overview(admin);
  assert.deepEqual([page.admins, page.channels.emails], [1, []]);
  assert.deepEqual(await service.test(admin), { started: true });
  const box = outbox();
  await minutePasses(); await watchRound(database, box.options);
  assert.deepEqual(box.mails.map((mail) => mail.to), ['staff0@example.test']);
  await listen(['ops@example.test']);
  assert.deepEqual((await whoIsTold(database, null)).emails, ['ops@example.test']);
  assert.equal((await service.overview(admin)).admins, 0);
  await sql.query("DELETE FROM platform_settings WHERE key='alert_channels'");
  await sql.query('UPDATE accounts SET deactivated_at=now() WHERE id=$1', [admin.accountId]);
  try { assert.deepEqual((await whoIsTold(database, null)).emails, [], 'a deactivated admin was told'); }
  finally { await sql.query('UPDATE accounts SET deactivated_at=NULL WHERE id=$1', [admin.accountId]); }
});
