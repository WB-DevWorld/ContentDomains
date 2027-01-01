import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContentService } from '../dist/content/content.service.js';
import { parseWhatsapp, saveWhatsapp } from '../dist/content/whatsapp.js';
import { saveContact } from '../dist/content/contacts.js';
import { countryTimeZone, memberTimeZone } from '../dist/countries/country-settings.js';
import { DEFAULT_PLACES_SETTINGS, diffCandidates, loadPlacesSettings, parsePlacesSettings, type Candidate } from '../dist/places/places-import.js';
import { DEFAULT_PROMOTION_SETTINGS, loadPromotionSettings } from '../dist/promotions/promotion-settings.js';
import { DEFAULT_PUSH_SETTINGS, isQuiet, plan, startOfDay } from '../dist/push/push-policy.js';

// M-236: Kenya and South Africa beside Ghana and Nigeria.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (text: string, params: unknown[] = []) => { const r = await connection.query(text, params); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }; } };
}
const sql = client(pg);
const content = new ContentService({ ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) } as any);
const dir = new URL('../migrations/', import.meta.url);
const FILE = '0184_kenya_south_africa.sql';
const migration = () => readFile(new URL(FILE, dir), 'utf8');
const value = async (key: string) => (await sql.query('SELECT value FROM commercial_settings WHERE key=$1', [key])).rows[0].value;
const ready = randomUUID();

before(async () => {
  for (const file of (await readdir(dir)).filter((name) => /^\d+.*\.sql$/.test(name) && name < FILE).sort()) await pg.exec(await readFile(new URL(file, dir), 'utf8'));
  // As on a server where staff saved both settings, with an import waiting that was compared with the old list.
  await sql.query(`INSERT INTO commercial_settings(key,value,updated_by) VALUES('places','{"countries":["GH","NG"],"weekly":true,"worldwide":true,"broadPopulation":1000000}','staff')
    ON CONFLICT (key) DO UPDATE SET value=excluded.value`);
  await sql.query(`UPDATE commercial_settings SET value=jsonb_set(value,'{countries}','{"GH":"Ghana","NG":"Nigeria","ZA":"Mzansi"}') WHERE key='promotion'`);
  await sql.query("INSERT INTO place_import_runs(id,status,countries) VALUES($1,'ready','{GH,KE,NG,ZA}')", [ready]);
  await pg.exec(await migration());
});
after(async () => { await pg.close(); });

const KNOWN: [string, string, string[]][] = [
  ['KE', 'Nairobi', ['Westlands', 'Kilimani', 'Karen', 'Langata', 'Eastleigh', 'South B', 'Buru Buru', 'Umoja', 'Kibra', 'Kasarani']],
  ['KE', 'Mombasa', ['Nyali', 'Bamburi', 'Likoni', 'Kisauni', 'Changamwe', 'Tudor', 'Old Town', 'Majengo', 'Mikindani', 'Shanzu']],
  ['ZA', 'Johannesburg', ['Sandton', 'Alex', 'Rosebank', 'Braamfontein', 'Hillbrow', 'Melville', 'Randburg', 'Midrand', 'Fourways', 'Lenasia']],
  ['ZA', 'Cape Town', ['Khayelitsha', 'Gugs', 'Langa', "Mitchell's Plain", 'Sea Point', 'Obs', 'Claremont', 'Bellville', 'Camps Bay', 'Woodstock']],
  ['ZA', 'Durban', ['Umhlanga', 'Umlazi', 'KwaMashu', 'Berea', 'Phoenix', 'Chatsworth', 'Pinetown', 'Toti', 'Westville', 'Morningside']],
];

test('ten neighbourhoods each in five cities are found first, by the names people use', async () => {
  for (const [country, city, names] of KNOWN) for (const name of names) {
    const { items } = await content.searchPlaces({ q: name, countryCode: country }) as any;
    assert.ok(items.slice(0, 3).some((item: any) => item.parentName === city), `${name}, ${city}: ${items.slice(0, 3).map((i: any) => `${i.name}/${i.parentName}`)}`);
  }
});

test('a large city or a county alone is not fine enough for a post, and is named as broad', async () => {
  for (const [country, name] of [['KE', 'Nairobi'], ['ZA', 'Joburg'], ['ZA', 'Gauteng'], ['KE', 'Kiambu County']] as const) {
    const { items, broad } = await content.searchPlaces({ q: name, countryCode: country }) as any;
    assert.ok(broad.length > 0, name);
    assert.ok(!items.some((item: any) => item.id === broad[0].id));
  }
  // The smaller cities can be chosen, by their old and new names.
  for (const [country, typed, name] of [['KE', 'Kisumu', 'Kisumu'], ['ZA', 'Port Elizabeth', 'Gqeberha'], ['ZA', 'Nelspruit', 'Mbombela'], ['KE', 'Rongai', 'Ongata Rongai']] as const) {
    assert.ok((await content.searchPlaces({ q: typed, countryCode: country }) as any).items.some((item: any) => item.name === name), typed);
  }
});

test('every place hangs under one that exists in its own country, and positions lie inside that country', async () => {
  const wrong = await sql.query(`SELECT p.name FROM places p LEFT JOIN places up ON up.id=p.parent_id WHERE p.country_code IN ('KE','ZA') AND p.kind<>'country' AND p.kind<>'region'
    AND (up.id IS NULL OR up.country_code<>p.country_code OR up.name<>p.parent_name)`);
  assert.deepEqual(wrong.rows, []);
  const outside = await sql.query(`SELECT name FROM places WHERE latitude IS NOT NULL AND ((country_code='KE' AND NOT (latitude BETWEEN -4.9 AND 5.1 AND longitude BETWEEN 33.8 AND 42))
    OR (country_code='ZA' AND NOT (latitude BETWEEN -35 AND -22 AND longitude BETWEEN 16.3 AND 33)))`);
  assert.deepEqual(outside.rows, []);
  const far = await sql.query(`SELECT p.name FROM places p JOIN places up ON up.id=p.parent_id WHERE p.country_code IN ('KE','ZA') AND p.kind='neighbourhood' AND p.latitude IS NOT NULL
    AND (abs(p.latitude-up.latitude)>0.6 OR abs(p.longitude-up.longitude)>0.7)`);
  assert.deepEqual(far.rows, []);
  const counted = (await sql.query("SELECT count(*)::int AS n, count(*) FILTER (WHERE kind='region')::int AS regions FROM places WHERE country_code IN ('KE','ZA')")).rows[0];
  assert.equal(counted.regions, 47 + 9);
  assert.ok(counted.n > 1800);
});

test('the migration is safe to run again, keeps what staff saved and drops the import that waited', async () => {
  const count = async () => (await sql.query("SELECT count(*)::int AS n FROM places")).rows[0].n;
  const first = [await count(), await value('places'), await value('promotion')];
  await pg.exec(await migration());
  assert.deepEqual([await count(), await value('places'), await value('promotion')], first);
  assert.deepEqual((await loadPlacesSettings(sql as any)).countries, ['GH', 'NG', 'KE', 'ZA']);
  assert.deepEqual((await loadPromotionSettings(sql as any)).settings.countries, { GH: 'Ghana', NG: 'Nigeria', ZA: 'Mzansi', KE: 'Kenya' });
  assert.equal((await sql.query('SELECT status FROM place_import_runs WHERE id=$1', [ready])).rows[0].status, 'discarded');
  assert.ok(['KE', 'ZA'].every((code) => DEFAULT_PLACES_SETTINGS.countries.includes(code) && DEFAULT_PROMOTION_SETTINGS.countries[code]));
});

test('an import gives an area the position near its own city, never that of a namesake in the same province', async () => {
  const candidate = (sourceId: string, latitude: number, longitude: number): Candidate => ({ source: 'geonames', sourceId, also: [], name: 'Newlands', aliases: [], country: 'ZA', region: 'Gauteng', parent: 'Somewhere', latitude, longitude, population: null, kind: 'neighbourhood', fine: true });
  const ours = (await sql.query("SELECT id,latitude FROM places WHERE name='Newlands' AND parent_name='Johannesburg'")).rows[0];
  assert.equal(ours.latitude, null);
  // The one in Pretoria is read first; the one in Johannesburg, second.
  const changes = await diffCandidates(sql as any, parsePlacesSettings({ countries: ['ZA'] }), [candidate('1', -25.79, 28.27), candidate('2', -26.18, 27.96)]);
  assert.deepEqual(changes.map((change) => [change.action, change.data.latitude]), [['add', -25.79], ['update', -26.18]]);
  assert.equal(changes[1]!.placeId, ours.id);
});

test('a number without its country code is read as one of the country the member lives in', async () => {
  const read = (typed: string, country: string | null) => parseWhatsapp(typed, 'your', country);
  for (const typed of ['0803 123 4567', '803 123 4567', '2348031234567', '+234 803 123 4567']) assert.equal(read(typed, 'NG'), '2348031234567', typed);
  for (const typed of ['0712 345 678', '712345678', '254712345678', '00254 712 345 678']) assert.equal(read(typed, 'KE'), '254712345678', typed);
  assert.equal(read('0110 123 456', 'KE'), '254110123456');
  for (const typed of ['082 123 4567', '82 123 4567', '27821234567', '+27 82 123 4567']) assert.equal(read(typed, 'ZA'), '27821234567', typed);
  assert.equal(read('0712345678', 'ZA'), '27712345678', 'the same digits are another number in South Africa');
  for (const country of ['GH', null]) assert.equal(read('024 123 4567', country), '233241234567');
  assert.equal(read('+233 24 123 4567', 'KE'), '233241234567', 'a full number is right everywhere');
  // Nothing is guessed: another country's short form, or a slip, is asked for again.
  for (const [typed, country] of [['024 123 4567', 'NG'], ['0803 123 4567', 'GH'], ['0712 345 678', 'GH'], ['082 123 4567', null], ['0110 123 456', null], ['0803 123 456', 'NG'], ['071234567', 'KE'], ['+254 0712 345 678', 'KE'], ['+27 082 123 4567', 'ZA'], ['07700 900123', 'GB'], ['0241234567', 'GB']]) {
    assert.throws(() => read(typed!, country as any), /WhatsApp number/, `${typed} ${country}`);
  }
  assert.throws(() => read('1', 'KE'), /like 0712 345 678, or with its country code/);
  assert.throws(() => read('1', 'GB'), /number with its country code, like \+44/);

  const kenyan = { accountId: randomUUID(), identityId: randomUUID() };
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,country) VALUES($1,'personal','Kenyan member','Free','KE')", [kenyan.accountId]);
  await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://four.example.test',$2,$3,'Kenyan member')", [kenyan.identityId, kenyan.identityId, kenyan.accountId]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [kenyan.identityId, kenyan.accountId]);
  assert.deepEqual(await saveWhatsapp(sql as any, kenyan, { number: '0712 345 678' }), { number: '254712345678' });
  assert.equal((await saveContact(sql as any, kenyan, { name: 'Sample', number: '0722 000 111' })).number, '254722000111');
  // A new organisation has no country: it is where the person acting for it lives.
  const salon = { accountId: randomUUID(), identityId: kenyan.identityId };
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,accesslobby_organization_id) VALUES($1,'organization','Salon','Free',$2)", [salon.accountId, randomUUID()]);
  assert.deepEqual(await saveWhatsapp(sql as any, salon, { number: '0712 345 678' }), { number: '254712345678' });
  await sql.query("UPDATE accounts SET country='ZA' WHERE id=$1", [salon.accountId]);
  assert.deepEqual(await saveWhatsapp(sql as any, salon, { number: '082 123 4567' }), { number: '27821234567' }, 'its own country wins');
});

test('the API and the web app read numbers with the same file', async () => {
  const web = new URL('../../web/src/features/connected/phone-numbers.ts', import.meta.url);
  assert.equal(await readFile(new URL('../src/content/phone-numbers.ts', import.meta.url), 'utf8'), await readFile(web, 'utf8'));
});

test('quiet hours, the summary and the day follow the clock of the member', () => {
  assert.deepEqual(['GH', 'NG', 'KE', 'ZA', 'US'].map(countryTimeZone), ['Africa/Accra', 'Africa/Lagos', 'Africa/Nairobi', 'Africa/Johannesburg', null]);
  assert.equal(memberTimeZone({ country: 'KE', time_zone: null }), 'Africa/Nairobi');
  assert.equal(memberTimeZone({ country: 'KE', time_zone: 'Europe/London' }), 'Europe/London', 'their own choice wins');
  for (const nothing of [undefined, { country: null, time_zone: null }, { country: 'US', time_zone: 'Nowhere/Town' }]) assert.equal(memberTimeZone(nothing), 'Africa/Accra');

  const at = (hour: number, minute = 0) => new Date(Date.UTC(2027, 0, 5, hour, minute));
  const item = (kind: string, createdAt: Date) => ({ id: randomUUID(), kind, title: kind, body: '', postId: null, eventKey: kind, createdAt });
  const sends = (now: Date, zone: string) => plan([item('comment', now)], DEFAULT_PUSH_SETTINGS, now, 0, undefined, zone).send.length;
  // 22:30 in Nairobi is 19:30 in Accra, and 22:30 in Accra is 01:30 in Nairobi.
  assert.deepEqual([sends(at(19, 30), 'Africa/Nairobi'), sends(at(19, 30), 'Africa/Accra')], [0, 1]);
  assert.equal(sends(at(22, 30), 'Africa/Accra'), 0);
  // 07:00 in Nairobi: awake there, still night in Accra.
  assert.deepEqual([isQuiet(at(4), undefined, 'Africa/Nairobi'), isQuiet(at(4), undefined, 'Africa/Accra')], [false, true]);
  // The followers' summary comes at 7 PM there: 16:00 in Accra.
  const digest = (now: Date) => plan([item('follow', at(9))], DEFAULT_PUSH_SETTINGS, now, 0, undefined, 'Africa/Nairobi').digest.length;
  assert.deepEqual([digest(at(15, 59)), digest(at(16))], [0, 1]);
  assert.equal(startOfDay(at(22), 'Africa/Nairobi').toISOString(), '2027-01-05T21:00:00.000Z');
  assert.equal(startOfDay(at(22), 'Africa/Accra').toISOString(), '2027-01-05T00:00:00.000Z');
});
