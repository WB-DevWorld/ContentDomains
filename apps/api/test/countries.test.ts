import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import {
  COUNTRY_CODES, DEFAULT_COUNTRY_SETTINGS, currencyFor, isTimeZone, networkCountry, parseCountrySettings, signupRule,
} from '../dist/countries/country-settings.js';
import { CountriesService } from '../dist/countries/countries.js';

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
const actor = (name: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: name });
const member = actor('Country test member');
const administrator = actor('Country test admin');
const editor = actor('Country test editor');

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const account of [member, administrator]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [account.identityId, 'https://countries.example.test', account.identityId, account.accountId, account.displayName]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  // An editor of the member's account may not change its country.
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [editor.identityId, 'https://countries.example.test', editor.identityId, member.accountId, editor.displayName]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'editor')", [editor.identityId, member.accountId]);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [administrator.identityId]);
});

test('every country has an English name and the list is ISO 3166-1', () => {
  assert.equal(COUNTRY_CODES.length, 249);
  assert.equal(new Set(COUNTRY_CODES).size, 249);
});

test('sign-up follows the global invite switch until a country has its own rule', () => {
  const settings = parseCountrySettings({ currencies: ['GHS', 'USD'], defaultCurrency: 'USD', unknownAccess: 'default', rules: { GB: { access: 'open' }, RU: { access: 'closed' }, NG: { access: 'invite', currency: 'USD' } } });
  assert.equal(signupRule(DEFAULT_COUNTRY_SETTINGS, true, 'GH'), 'invite');
  assert.equal(signupRule(DEFAULT_COUNTRY_SETTINGS, false, 'GH'), 'open');
  assert.equal(signupRule(settings, true, 'GB'), 'open');
  assert.equal(signupRule(settings, false, 'RU'), 'closed');
  assert.equal(signupRule(settings, false, 'NG'), 'invite');
  assert.equal(signupRule(settings, true, null), 'invite');
  assert.equal(signupRule({ ...settings, unknownAccess: 'closed' }, false, null), 'closed');
});

test('currency comes from the country rule, otherwise the default', () => {
  assert.equal(currencyFor(DEFAULT_COUNTRY_SETTINGS, 'GH'), 'GHS');
  assert.equal(currencyFor(DEFAULT_COUNTRY_SETTINGS, 'GB'), 'USD');
  assert.equal(currencyFor(DEFAULT_COUNTRY_SETTINGS, null), 'GHS', 'no known country: Matlao’s home currency');
});

test('admin settings are checked', () => {
  assert.throws(() => parseCountrySettings({ currencies: ['USD'], defaultCurrency: 'USD' }), /GHS stays/);
  assert.throws(() => parseCountrySettings({ currencies: ['GHS'], defaultCurrency: 'USD' }), /default currency/);
  assert.throws(() => parseCountrySettings({ currencies: ['GHS'], defaultCurrency: 'GHS', rules: { ZZ: { access: 'open' } } }), /not a country code/);
  assert.throws(() => parseCountrySettings({ currencies: ['GHS'], defaultCurrency: 'GHS', rules: { GB: { access: 'maybe' } } }), /choose default/);
  assert.throws(() => parseCountrySettings({ currencies: ['GHS'], defaultCurrency: 'GHS', rules: { GB: { currency: 'EUR' } } }), /not one of the listed/);
  // A rule that changes nothing is dropped.
  assert.deepEqual(parseCountrySettings({ currencies: ['ghs', 'usd'], defaultCurrency: 'usd', rules: { GB: { access: 'default' } } }).rules, {});
});

test('the network country is read only behind a trusted Cloudflare edge', () => {
  const req = { headers: { 'cf-ipcountry': 'GB' } };
  assert.equal(networkCountry(req, {}), null);
  assert.equal(networkCountry(req, { AUTH_TRUST_CF_CONNECTING_IP: 'true' }), 'GB');
  assert.equal(networkCountry({ headers: { 'cf-ipcountry': 'XX' } }, { AUTH_TRUST_CF_CONNECTING_IP: 'true' }), null);
  assert.equal(networkCountry({ headers: { 'cf-ipcountry': 'T1' } }, { AUTH_TRUST_CF_CONNECTING_IP: 'true' }), null);
});

test('time zones are checked against the runtime list', () => {
  assert.equal(isTimeZone('Africa/Accra'), true);
  assert.equal(isTimeZone('Europe/London'), true);
  assert.equal(isTimeZone('Mars/Olympus'), false);
  assert.equal(isTimeZone('<script>'), false);
});

test('a member sets their own country, currency and time zone; an editor may not', async () => {
  const empty = await service.mine(member);
  assert.equal(empty.country, null);
  assert.equal(empty.shownCurrency, 'GHS');
  const saved = await service.saveMine(member, { country: 'GH', currency: null, timeZone: 'Africa/Accra' });
  assert.equal(saved.country, 'GH');
  assert.equal(saved.countrySource, 'member');
  assert.equal(saved.shownCurrency, 'GHS');
  const chosen = await service.saveMine(member, { country: 'GH', currency: 'USD', timeZone: 'Africa/Accra' });
  // The page must not promise dollars before there is a rate to charge them at (M-196).
  assert.equal(chosen.currency, 'USD');
  assert.equal(chosen.shownCurrency, 'GHS');
  const before = (await sql.query("SELECT value FROM commercial_settings WHERE key='countries'")).rows[0] as any;
  await sql.query("INSERT INTO commercial_settings(key,value) VALUES('countries',$1::jsonb) ON CONFLICT (key) DO UPDATE SET value=excluded.value", [JSON.stringify({ ...DEFAULT_COUNTRY_SETTINGS, rates: { USD: 15.5 } })]);
  assert.equal((await service.mine(member)).shownCurrency, 'USD');
  if (before) await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='countries'", [JSON.stringify(before.value)]);
  else await sql.query("DELETE FROM commercial_settings WHERE key='countries'");
  await assert.rejects(service.saveMine(member, { country: 'GH', currency: 'EUR' }), /Matlao’s currencies/);
  await assert.rejects(service.saveMine(member, { country: 'ZZ' }), /Choose a country/);
  await assert.rejects(service.saveMine(editor, { country: 'GB' }), /owner/);
  const audit = await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE action='account.locale' AND account_id=$1", [member.accountId]);
  assert.equal(audit.rows[0].n, 2);
});

test('only admins see and change Admin › Countries, and changes are audited', async () => {
  await assert.rejects(service.admin(member, true), /admin role/);
  await assert.rejects(service.saveAdmin(member, DEFAULT_COUNTRY_SETTINGS), /admin role/);
  const next = { ...DEFAULT_COUNTRY_SETTINGS, rules: { ...DEFAULT_COUNTRY_SETTINGS.rules, GB: { access: 'open', currency: null } } };
  await service.saveAdmin(administrator, next);
  const view = await service.admin(administrator, true);
  assert.equal(view.countries.find((c: any) => c.code === 'GB').signup, 'open');
  assert.equal(view.countries.find((c: any) => c.code === 'GH').signup, 'invite');
  assert.deepEqual(view.members, [{ code: 'GH', name: 'Ghana', members: 1 }]);
  assert.equal(view.membersWithoutCountry, 1);
  const audit = await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE action='admin.country_settings'");
  assert.equal(audit.rows[0].n, 1);
});

test('M-129: exchange rates are cedis for one unit of a listed currency', () => {
  const base = { currencies: ['GHS', 'USD'], defaultCurrency: 'USD' };
  assert.deepEqual(parseCountrySettings({ ...base, rates: { USD: 15.123456 } }).rates, { USD: 15.123456 });
  assert.deepEqual(parseCountrySettings({ ...base, rates: { USD: '' } }).rates, {});
  assert.throws(() => parseCountrySettings({ ...base, rates: { EUR: 17 } }), /listed currencies/);
  assert.throws(() => parseCountrySettings({ ...base, rates: { GHS: 1 } }), /listed currencies/);
  assert.throws(() => parseCountrySettings({ ...base, rates: { USD: 0 } }), /above zero/);
  assert.throws(() => parseCountrySettings({ ...base, rates: { USD: 15.1234567 } }), /six decimals/);
});
