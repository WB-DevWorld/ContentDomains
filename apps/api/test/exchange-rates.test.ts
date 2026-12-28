import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { DEFAULT_COUNTRY_SETTINGS, loadCountrySettings, parseCountrySettings, rateIsFresh, staleRates } from '../dist/countries/country-settings.js';
import { dailyRateCheck, proposeRates, readRates, runRateCheck, storedRateCheck, waitingRates } from '../dist/countries/exchange-rates.js';
import { CountriesService } from '../dist/countries/countries.js';
import { DEFAULT_PLAN_SETTINGS } from '../dist/billing/plan-settings.js';
import { pricingFor } from '../dist/billing/pricing.js';

// M-214: daily exchange rates, their margin and hold, and rates too old to use.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const service = new CountriesService(database as any);
const admin = { identityId: randomUUID(), accountId: randomUUID() };

/** A stand-in for open.er-api.com: USD-based table. */
function source(ghsPerUsd: number, extra: Record<string, number> = {}, status = 200) {
  const calls: string[] = [];
  const request = (async (url: string) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ result: 'success', base_code: 'USD', time_last_update_unix: 1798416001, rates: { USD: 1, GHS: ghsPerUsd, ...extra } }), { status });
  }) as unknown as typeof fetch;
  return { request, calls };
}
async function setCountries(value: unknown) {
  await sql.query(`INSERT INTO commercial_settings(key,value,updated_at) VALUES('countries',$1::jsonb,now())
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()`, [JSON.stringify(value)]);
  await sql.query("DELETE FROM platform_settings WHERE key='exchange_rate_check'");
}

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Rates admin','Free')", [admin.accountId]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [admin.identityId, 'https://rates.example.test', admin.identityId, admin.accountId, 'Rates admin']);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [admin.identityId, admin.accountId]);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
});

test('settings: manual by default, limits checked', () => {
  const base = { currencies: ['GHS', 'USD'], defaultCurrency: 'USD' };
  const parsed = parseCountrySettings(base);
  assert.equal(parsed.rateUpdates, 'manual');
  assert.equal(parsed.rateMarginPercent, 2);
  assert.equal(parsed.rateHoldPercent, 10);
  assert.equal(parsed.rateMaxAgeDays, 14);
  assert.equal(parseCountrySettings({ ...base, rateMarginPercent: 2.3 }).rateMarginPercent, 2.3);
  assert.throws(() => parseCountrySettings({ ...base, rateUpdates: 'hourly' }), /manual or daily/);
  assert.throws(() => parseCountrySettings({ ...base, rateMarginPercent: 25 }), /between 0 and 20/);
  assert.throws(() => parseCountrySettings({ ...base, rateMaxAgeDays: 0 }), /between 1 and 90/);
});

test('the source table becomes cedis for one unit of each listed currency', async () => {
  const { request } = source(15, { EUR: 0.75 });
  const read = await readRates(['GHS', 'USD', 'EUR', 'XYZ'], request);
  assert.deepEqual(read.cedisPer, { USD: 15, EUR: 20 });
  assert.ok(read.updatedAt);
  await assert.rejects(readRates(['USD'], source(15, {}, 500).request), /answered 500/);
  await assert.rejects(readRates(['USD'], (async () => new Response('{"result":"error"}')) as unknown as typeof fetch), /no cedi rate/);
});

test('margin is added and a big move waits for staff', () => {
  const settings = { ...DEFAULT_COUNTRY_SETTINGS, rates: { USD: 15 } };
  assert.deepEqual(proposeRates(settings, { USD: 15.5 }), { proposed: { USD: 15.81 }, applied: ['USD'], held: [] });
  assert.equal(proposeRates({ ...settings, rates: {} }, { NGN: 0.0075 }).proposed.NGN, 0.00765, 'six decimals for small units');
  const jump = proposeRates(settings, { USD: 20 });
  assert.deepEqual(jump.applied, []);
  assert.deepEqual(jump.held, [{ code: 'USD', from: 15, to: 20.4 }]);
  assert.deepEqual(proposeRates({ ...settings, rates: {} }, { USD: 20 }).applied, ['USD'], 'a first rate is applied');
});

test('a rate older than its days is not used: members see and pay cedis', () => {
  const now = Date.UTC(2027, 0, 20);
  const countries = { ...DEFAULT_COUNTRY_SETTINGS, rates: { USD: 15 }, rateSetAt: { USD: new Date(Date.UTC(2027, 0, 10)).toISOString() } };
  assert.equal(rateIsFresh(countries, 'USD', now), true);
  assert.equal(pricingFor(DEFAULT_PLAN_SETTINGS, countries, 'USD', now).shown, 'USD');
  const old = { ...countries, rateMaxAgeDays: 7 };
  assert.equal(rateIsFresh(old, 'USD', now), false);
  assert.deepEqual(staleRates(old, now), ['USD']);
  const pricing = pricingFor(DEFAULT_PLAN_SETTINGS, old, 'USD', now);
  assert.equal(pricing.shown, 'GHS');
  assert.equal(pricing.rate, 1);
});

test('rates saved before dates existed count from the last save', async () => {
  await setCountries({ currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: { USD: 15.5 } });
  const loaded = await loadCountrySettings(sql);
  assert.ok(Date.now() - Date.parse(loaded.rateSetAt.USD!) < 60_000);
});

test('daily updates apply the day’s rate once a day, audited; manual only shows it', async () => {
  const day = new Date(Date.UTC(2027, 0, 5, 6));
  await setCountries({ currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: { USD: 15 }, rateSetAt: { USD: '2027-01-01T00:00:00.000Z' }, rateUpdates: 'manual' });
  assert.equal(await runRateCheck(database as any, { request: source(15.5).request, now: day }), null, 'manual: the worker does nothing');
  const shown = await runRateCheck(database as any, { force: true, request: source(15.5).request, now: day });
  assert.deepEqual(shown?.applied, []);
  assert.equal(shown?.proposed.USD, 15.81);
  assert.equal((await loadCountrySettings(sql)).rates.USD, 15, 'manual: staff’s rate stays');

  await setCountries({ currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: { USD: 15 }, rateSetAt: { USD: '2027-01-01T00:00:00.000Z' }, rateUpdates: 'daily' });
  const first = source(15.5);
  const check = await runRateCheck(database as any, { request: first.request, now: day });
  assert.deepEqual(check?.applied, ['USD']);
  const after = await loadCountrySettings(sql);
  assert.equal(after.rates.USD, 15.81);
  assert.equal(after.rateSetAt.USD, day.toISOString());
  const audit = (await sql.query("SELECT metadata FROM audit_events WHERE action='admin.exchange_rates' ORDER BY created_at DESC LIMIT 1")).rows[0] as any;
  assert.deepEqual(audit.metadata.after, { USD: 15.81 });
  assert.equal(await runRateCheck(database as any, { request: first.request, now: new Date(day.getTime() + 3_600_000) }), null, 'not again the same day');
  assert.equal(first.calls.length, 1);
  assert.ok(await runRateCheck(database as any, { request: first.request, now: new Date(day.getTime() + 86_400_000) }), 'again the next day');
});

test('a big move waits and the watch tells staff; a failed read is retried an hour later', async () => {
  const day = new Date(Date.UTC(2027, 0, 5, 6));
  await setCountries({ currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: { USD: 15 }, rateSetAt: { USD: day.toISOString() }, rateUpdates: 'daily' });
  await assert.rejects(dailyRateCheck(database as any, source(20).request, day), (error: Error) => /USD rate moved more than 10%/.test(error.name));
  assert.equal((await loadCountrySettings(sql)).rates.USD, 15);

  await setCountries({ currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: { USD: 15 }, rateSetAt: { USD: day.toISOString() }, rateUpdates: 'daily' });
  const down = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
  await assert.rejects(runRateCheck(database as any, { request: down, now: day }), /did not answer/);
  assert.match((await storedRateCheck(sql))?.error ?? '', /did not answer/);
  await dailyRateCheck(database as any, down, new Date(day.getTime() + 30 * 60_000));
  await assert.rejects(runRateCheck(database as any, { request: down, now: new Date(day.getTime() + 61 * 60_000) }), /did not answer/, 'tried again after an hour');
});

test('the watch tells staff when a rate is too old to use', async () => {
  await setCountries({ currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: { USD: 15 }, rateSetAt: { USD: '2027-01-01T00:00:00.000Z' }, rateUpdates: 'manual' });
  await dailyRateCheck(database as any, undefined, new Date(Date.UTC(2027, 0, 10)));
  await assert.rejects(dailyRateCheck(database as any, undefined, new Date(Date.UTC(2027, 0, 20))), (error: Error) => /USD rate is older than 14 days/.test(error.name));
});

test('saving Admin › Countries dates a changed rate and keeps an unchanged one', async () => {
  await setCountries({ currencies: ['GHS', 'USD', 'EUR'], defaultCurrency: 'USD', rates: { USD: 15, EUR: 17 }, rateSetAt: { USD: '2027-01-01T00:00:00.000Z', EUR: '2027-01-01T00:00:00.000Z' } });
  const saved = await service.saveAdmin(admin as any, { currencies: ['GHS', 'USD', 'EUR'], defaultCurrency: 'USD', rates: { USD: 15, EUR: 18 }, rateSetAt: { EUR: '2020-01-01T00:00:00.000Z' } });
  assert.equal(saved.rateSetAt.USD, '2027-01-01T00:00:00.000Z');
  assert.ok(Date.now() - Date.parse(saved.rateSetAt.EUR!) < 60_000, 'the browser cannot date a rate');
  const view = await service.admin(admin as any, false);
  assert.ok(Array.isArray(view.staleRates));
  assert.equal(view.rateSource, 'Rates By Exchange Rate API');
});

test('review fixes: a page opened before a daily update does not put back the older rate; staff can renew an old rate', async () => {
  await setCountries({ currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: { USD: 15.81 }, rateSetAt: { USD: '2027-01-05T06:00:00.000Z' }, rateUpdates: 'daily' });
  // The page loaded USD 15 before the worker applied 15.81; staff only change the margin.
  const saved = await service.saveAdmin(admin as any, { currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: { USD: 15 }, loadedRates: { USD: 15 }, rateUpdates: 'daily', rateMarginPercent: 3 });
  assert.equal(saved.rates.USD, 15.81);
  assert.equal(saved.rateSetAt.USD, '2027-01-05T06:00:00.000Z');
  assert.equal(saved.rateMarginPercent, 3);
  const renewed = await service.saveAdmin(admin as any, { currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: { USD: 15.81 }, loadedRates: { USD: 15.81 }, renewRates: ['USD'] });
  assert.ok(Date.now() - Date.parse(renewed.rateSetAt.USD!) < 60_000);
});

test('review fixes: an accepted held move stops waiting; a source away for two days is told', async () => {
  const day = new Date(Date.UTC(2027, 0, 5, 6));
  const settings = { ...DEFAULT_COUNTRY_SETTINGS, rateUpdates: 'daily' as const, rates: { USD: 15 }, rateSetAt: { USD: '2027-01-04T00:00:00.000Z' } };
  const check = { checkedAt: day.toISOString(), sourceUpdatedAt: null, proposed: { USD: 20.4 }, applied: [], held: [{ code: 'USD', from: 15, to: 20.4 }], automatic: true };
  assert.equal(waitingRates(settings, check).length, 1);
  assert.equal(waitingRates({ ...settings, rates: { USD: 20.4 }, rateSetAt: { USD: new Date(day.getTime() + 60_000).toISOString() } }, check).length, 0);

  await setCountries({ currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: { USD: 15 }, rateSetAt: { USD: day.toISOString() }, rateUpdates: 'daily' });
  await runRateCheck(database as any, { request: source(15.2).request, now: day });
  const down = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
  const later = (hours: number) => new Date(day.getTime() + hours * 3_600_000);
  await assert.rejects(dailyRateCheck(database as any, down, later(25)));
  await dailyRateCheck(database as any, down, later(25.5)).catch((error) => assert.fail(`told too early: ${error.name}`));
  await assert.rejects(dailyRateCheck(database as any, down, later(73.5)), /did not answer/, 'tried again each hour');
  await assert.rejects(dailyRateCheck(database as any, down, later(73.7)), (error: Error) => /could not be read for more than 2 days/.test(error.name));
});

test('second review: an untouched rate removed meanwhile is not brought back', async () => {
  await setCountries({ currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: {}, rateUpdates: 'manual' });
  const saved = await service.saveAdmin(admin as any, { currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: { USD: 15 }, loadedRates: { USD: 15 } });
  assert.deepEqual(saved.rates, {});
  const typed = await service.saveAdmin(admin as any, { currencies: ['GHS', 'USD'], defaultCurrency: 'USD', rates: { USD: 16 }, loadedRates: {} });
  assert.equal(typed.rates.USD, 16);
});
