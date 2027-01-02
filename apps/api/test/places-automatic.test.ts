import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { gzipSync, strToU8, zipSync } from 'fflate';
import { DEFAULT_PLACES_SETTINGS, parsePlacesSettings, stagePlacesImport, CSC_CITIES_URL, GEONAMES_BASE } from '../dist/places/places-import.js';
import { PlacesAdminService, queueWeeklyPlacesImport } from '../dist/places/places-admin.service.js';
import { AdminService } from '../dist/admin/admin.service.js';
import { ContentService } from '../dist/content/content.service.js';
import { unlimitedWrites } from '../dist/content/write-limits.js';

const pg = new PGlite();
function client(connection: any) {
  return { query: async (sql: string, params: unknown[] = []) => { const r = await connection.query(sql, params); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }; } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const admin = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: 'Places admin' };
const member = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: 'Member' };
const places = new PlacesAdminService(database as any);
const content = new ContentService(database as any);

// GeoNames columns: id, name, ascii, alternates, lat, lng, class, code, country, cc2, admin1, admin2, admin3, admin4, population, ...
const geo = (id: number, name: string, alternates: string, lat: number, lng: number, code: string, population: number) =>
  [id, name, name, alternates, lat, lng, code === 'ADM1' ? 'A' : 'P', code, 'GH', '', '07', '', '', '', population, '', '', 'Africa/Accra', '2026-12-01'].join('\t');
const ghana = (rows: string[]) => zipSync({ 'GH.txt': strToU8(rows.join('\n') + '\n'), 'readme.txt': strToU8('fixture') });
const baseRows = [
  geo(2306104, 'Accra', 'Akra,Nkran,Аккра', 5.556, -0.1969, 'PPLC', 2_388_000),
  geo(9000001, 'Osu', 'Christiansborg', 5.556, -0.18, 'PPLX', 0),
  geo(9000002, 'Abelenkpe', '', 5.6, -0.2, 'PPLX', 0),
  geo(9000003, 'Nyamekrom Test Village', 'Nyamekrom', 6.2, -1.1, 'PPL', 800),
  geo(9000004, 'Old Fort Ruins', '', 5.5, -0.2, 'PPLH', 0),
  geo(9000005, 'Greater Accra', '', 5.7, -0.1, 'ADM1', 0),
  ...Array.from({ length: 120 }, (_, i) => geo(9100000 + i, `Fixture Hamlet ${i}`, '', 7 + i / 100, -1, 'PPL', 100)),
];
const csc = (rows: string[][]) => gzipSync(strToU8([
  'id,name,county_id,state_id,state_code,state_name,country_id,country_code,country_name,latitude,longitude,native,type,type_local,level,parent_id,population,population_year,timezone,wikiDataId',
  ...rows.map((r) => r.join(',')),
].join('\n') + '\n'));
const cscRows = [
  ['1', 'Osu', '', '1', 'AA', 'Greater Accra', '83', 'GH', 'Ghana', '5.5565', '-0.1805', '', 'area', '', '', '', '', '', 'Africa/Accra', ''],
  ['2', '"Kokrobite, Beach"', '', '1', 'AA', 'Greater Accra', '83', 'GH', 'Ghana', '5.49', '-0.36', '', 'city', '', '', '', '', '', 'Africa/Accra', ''],
  ['3', 'Ashanti', '', '2', 'AH', 'Ashanti', '83', 'GH', 'Ghana', '6.7', '-1.6', '', 'adm1', '', '', '', '', '', 'Africa/Accra', ''],
  ['4', 'Lagos', '', '9', 'LA', 'Lagos', '161', 'NG', 'Nigeria', '6.45', '3.39', '', 'city', '', '', '', '', '', 'Africa/Lagos', ''],
];
let files: Record<string, Uint8Array | string> = {};
const fetcher = async (url: string) => {
  const file = files[url];
  if (file === undefined) return { ok: false, status: 404, body: null, text: async () => '' };
  const bytes = typeof file === 'string' ? strToU8(file) : file;
  return { ok: true, status: 200, body: new Blob([bytes]).stream(), text: async () => typeof file === 'string' ? file : '' };
};
const setFiles = (ghRows: string[], cRows = cscRows) => {
  files = {
    [GEONAMES_BASE + 'admin1CodesASCII.txt']: 'GH.07\tGreater Accra\tGreater Accra\t300519\nGH.02\tAshanti\tAshanti\t1\n',
    [GEONAMES_BASE + 'GH.zip']: ghana(ghRows),
    [CSC_CITIES_URL]: csc(cRows),
  };
};

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(file, dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const who of [admin, member]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [who.accountId, who.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [who.identityId, 'https://identity.example.test', who.identityId, who.accountId, who.displayName]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
  await places.saveSettings(admin, { countries: ['GH'], broadPopulation: 1_000_000, weekly: true });
});
after(async () => { await pg.close(); });


// M-239: harmless changes apply themselves, the rest waits for staff.
const overviewService = new AdminService(database as any, null as any);
const one = async (text: string, params: unknown[] = []) => (await sql.query(text, params)).rows[0] as any;
const placeOf = (name: string) => one("SELECT * FROM places WHERE name=$1 AND country_code='GH' AND status<>'merged'", [name]);
/** One weekly check, as the worker runs it. */
async function check(rows: string[], cRows = cscRows, files2: Record<string, string[]> = {}) {
  setFiles(rows, cRows);
  for (const [country, lines] of Object.entries(files2)) files[`${GEONAMES_BASE}${country}.zip`] = zipSync({ [`${country}.txt`]: strToU8(lines.join('\n') + '\n') });
  await sql.query("UPDATE place_import_runs SET created_at=created_at-interval '8 days',decided_at=decided_at-interval '8 days'");
  const id = await database.transaction((c: any) => queueWeeklyPlacesImport(c));
  assert.ok(id, 'the weekly check starts');
  await stagePlacesImport(database as any, fetcher as any, id);
  const overview = await places.overview(admin) as any;
  return { run: overview.runs.find((r: any) => r.id === id), waiting: overview.runs.find((r: any) => r.status === 'ready') ?? null, overview };
}
async function use(placeId: string, name = 'Braids at home') {
  const id = randomUUID();
  await sql.query("INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES($1::uuid,$2,$1::text,'x','service',$3,'d',$4)", [id, member.accountId, name, placeId]);
  return id;
}
const without = (rows: string[], ...names: string[]) => rows.filter((row) => !names.some((name) => row.split('\t')[1] === name));
let rows = baseRows;

test('it is on unless an admin switches it off', () => {
  assert.equal(DEFAULT_PLACES_SETTINGS.automatic, true);
  assert.equal(parsePlacesSettings({ countries: ['GH'] }).automatic, true, 'settings saved before M-239');
  assert.equal(parsePlacesSettings({ automatic: false }).automatic, false);
});

test('the first import is never applied by itself', async () => {
  const { run } = await check(rows);
  assert.equal(run.status, 'ready'); assert.equal(run.reasons.whole, 'first'); assert.equal(run.automatic, false);
  assert.equal(await placeOf('Nyamekrom Test Village'), undefined);
  assert.equal((await overviewService.attentionSummary(admin as any) as any).placeUpdates.total, 1);
  await places.decide(admin, run.id, 'activate');
  assert.equal((await overviewService.attentionSummary(admin as any) as any).placeUpdates.total, 0);
});

test('a normal week applies itself, is recorded and can be undone', async () => {
  rows = [...without(rows, 'Fixture Hamlet 1'), geo(9300001, 'Newly Mapped', 'Mapped Anew', 6.9, -1.2, 'PPL', 300), geo(9300099, 'Nobody Uses This', 'Nobody Uses This', 6.7, -1.4, 'PPL', 300)]
    .map((row) => row.replace('Fixture Hamlet 2\tFixture Hamlet 2\t', 'Fixture Hamlet 2\tFixture Hamlet 2\tHamlet Two'));
  const { run, waiting, overview } = await check(rows);
  assert.deepEqual([run.status, run.automatic, waiting], ['active', true, null]);
  assert.deepEqual([run.counts.add, run.counts.update, run.counts.retire], [2, 1, 1]);
  assert.equal((await placeOf('Newly Mapped')).status, 'approved');
  assert.equal((await placeOf('Fixture Hamlet 1')).status, 'retired');
  assert.deepEqual((await placeOf('Fixture Hamlet 2')).aliases, ['Hamlet Two']);
  assert.equal(overview.applied.runId, run.id);
  const record = await one("SELECT actor_id,metadata FROM audit_events WHERE action='places.import_applied' AND resource_id=$1", [run.id]);
  assert.equal(record.actor_id, null); assert.equal(record.metadata.add, 2);
  // A check without news keeps the last real one undoable.
  const quiet = await check(rows);
  assert.deepEqual([quiet.run.status, quiet.run.counts.add, quiet.run.canRollBack], ['active', 0, false]);
  assert.equal(quiet.overview.runs.find((r: any) => r.id === run.id).canRollBack, true);
  // Somebody uses the new place by now: undoing the week must not take it away.
  await use((await placeOf('Newly Mapped')).id);
  // A draft where nobody chose a place yet must not keep the other new places.
  await sql.query('INSERT INTO post_drafts(account_id,generation,version,place_id) VALUES($1,$2,1,NULL)', [member.accountId, randomUUID()]);
  await places.decide(admin, run.id, 'rollback');
  assert.equal((await placeOf('Nobody Uses This')).status, 'retired');
  assert.equal((await placeOf('Newly Mapped')).status, 'approved');
  assert.equal((await placeOf('Fixture Hamlet 1')).status, 'approved');
  assert.deepEqual((await placeOf('Fixture Hamlet 2')).aliases, []);
  // And the next check does not quietly do it again.
  const again = await check(rows);
  assert.deepEqual(again.waiting.reasons.held, { undone: 3 });
  assert.equal((await placeOf('Fixture Hamlet 1')).status, 'approved');
  await places.decide(admin, again.waiting.id, 'activate');
  assert.equal((await placeOf('Fixture Hamlet 1')).status, 'retired');
});

test('what would change a place in use waits, the rest of the week goes ahead', async () => {
  const gone = await placeOf('Fixture Hamlet 10'); const renamed = await placeOf('Fixture Hamlet 11'); const moved = await placeOf('Fixture Hamlet 12');
  for (const place of [gone, renamed, moved]) await use(place.id);
  rows = without(rows, 'Fixture Hamlet 10', 'Fixture Hamlet 11', 'Fixture Hamlet 12', 'Fixture Hamlet 13', 'Fixture Hamlet 14', 'Fixture Hamlet 15').concat(
    geo(9100011, 'Another Name', 'Kept Spelling', 7.11, -1, 'PPL', 150),
    geo(9100012, 'Fixture Hamlet 12', '', 7.15, -1, 'PPL', 100), // about 3 km, in use
    geo(9100013, 'Fixture Hamlet 13', '', 9.5, -1, 'PPL', 100), // far, not in use
    geo(9100014, 'Fixture Hamlet 14', '', 7.14, -1, 'PPL', 9_000_000), // suddenly a giant
    geo(9100015, 'Fixture Hamlet 15', '', 7.16, -1, 'PPL', 100), // about 1 km: a small correction
    geo(9300002, 'Win money www.example.com', '', 6.91, -1.25, 'PPL', 10),
    geo(9300003, 'Honest Newcomer', '', 6.92, -1.3, 'PPL', 10));
  const { run, waiting, overview } = await check(rows);
  assert.equal(run.automatic, true);
  assert.equal((await placeOf('Honest Newcomer')).status, 'approved');
  assert.equal(await placeOf('Win money www.example.com'), undefined);
  const byId = async (id: string) => one('SELECT * FROM places WHERE id=$1', [id]);
  assert.equal((await byId(gone.id)).status, 'approved');
  // The name waits; the new spelling and the number of people of the same record do not.
  const after = await byId(renamed.id);
  assert.deepEqual([after.name, after.population], ['Fixture Hamlet 11', 150]); assert.ok(after.aliases.includes('Kept Spelling'));
  assert.equal((await byId(moved.id)).latitude, moved.latitude);
  assert.ok((await placeOf('Fixture Hamlet 13')).latitude < 8);
  assert.equal((await placeOf('Fixture Hamlet 14')).is_fine, true);
  assert.equal((await placeOf('Fixture Hamlet 15')).latitude, 7.16);
  // Its neighbours are not shown as part of the sudden giant either.
  assert.equal((await one("SELECT count(*)::int AS n FROM places WHERE parent_name='Fixture Hamlet 14'")).n, 0);
  const { size, ...others } = waiting.reasons.held;
  assert.equal(waiting.reasons.rest, true); assert.ok(size > 20); assert.deepEqual(others, { used: 3, moved: 1, name: 1 });
  const example = overview.sample.find((row: any) => row.newName === 'Another Name');
  assert.deepEqual([example.name, example.held, example.uses], ['Fixture Hamlet 11', 'used', 1]);

  // A later check looks at them again instead of waiting behind them, and does not pile up.
  const later = await check(rows);
  assert.equal(later.overview.runs.filter((r: any) => r.status === 'ready').length, 1);
  assert.deepEqual(later.waiting.reasons.held, waiting.reasons.held);
  assert.notEqual(later.waiting.id, waiting.id);
  await assert.rejects(places.decide(admin, waiting.id, 'activate'), /newer check/);
  // Staff say no: the same changes are not asked about again, a different one is.
  await places.decide(admin, later.waiting.id, 'discard');
  assert.equal((await check(rows)).waiting, null);
  rows = rows.map((row) => row.replaceAll('Another Name', 'Third Name'));
  const third = await check(rows);
  assert.deepEqual(third.waiting.reasons.held, { used: 1 });
  await places.decide(admin, third.waiting.id, 'activate');
  assert.equal((await byId(renamed.id)).name, 'Third Name');
  await places.decide(admin, third.waiting.id, 'rollback');
  assert.equal((await byId(renamed.id)).name, 'Fixture Hamlet 11');
  await places.decide(admin, (await check(rows)).waiting.id, 'discard');
});

test('a new source for a place does not bring back what staff rolled back', async () => {
  const renamedRows = rows.map((row) => row.replaceAll('Fixture Hamlet 60', 'Rolled Name'));
  const { run } = await check(renamedRows);
  assert.equal((await placeOf('Rolled Name')).status, 'approved');
  await places.decide(admin, run.id, 'rollback');
  const { waiting } = await check(renamedRows);
  assert.deepEqual(waiting.reasons.held, { undone: 1 });
  const at = await placeOf('Fixture Hamlet 60');
  const more = [...cscRows, ['60', 'Rolled Name', '', '1', 'AA', 'Greater Accra', '83', 'GH', 'Ghana', String(at.latitude), String(at.longitude), '', 'village', '', '', '', '', '', 'Africa/Accra', '']];
  assert.equal((await check(renamedRows, more)).run.automatic, true);
  const later = await check(renamedRows, more);
  assert.deepEqual(later.waiting.reasons.held, { undone: 1 });
  assert.equal((await placeOf('Rolled Name')), undefined);
  await check(rows);
});

test('nothing is taken from a record that may be another place of the same name (the Dome case)', async () => {
  const id = randomUUID();
  const accra = await placeOf('Accra');
  await sql.query("INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status,source,parent_id) VALUES($1,'Dometest','Accra','Greater Accra','GH','neighbourhood',true,'approved','matlao-catalogue',$2)", [id, accra.id]);
  const next = [...rows, geo(9300040, 'Dometest', 'Wrongspelling', accra.latitude + 0.2, accra.longitude, 'PPL', 20)];
  const { waiting } = await check(next);
  assert.deepEqual(waiting.reasons.held, { position: 1 });
  const untouched = async () => { const row = await one('SELECT aliases,latitude FROM places WHERE id=$1', [id]); return [row.aliases, row.latitude, (await sql.query('SELECT 1 FROM place_sources WHERE place_id=$1', [id])).rows.length]; };
  assert.deepEqual(await untouched(), [[], null, 0]);
  await places.decide(admin, waiting.id, 'discard');
  assert.equal((await check(next)).waiting, null);
  assert.deepEqual(await untouched(), [[], null, 0]);
});

test('if a place turns out to be in use while the update runs, nothing of it is applied', async () => {
  // Stands for a member who posts in the very moment: the service appears when the place is retired.
  await sql.query(`CREATE FUNCTION test_race() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES(gen_random_uuid(),'${member.accountId}','race','x','service','Race','d',NEW.id); RETURN NEW; END $$`);
  await sql.query("CREATE TRIGGER test_race AFTER UPDATE ON places FOR EACH ROW WHEN (NEW.status='retired' AND NEW.name='Fixture Hamlet 20') EXECUTE FUNCTION test_race()");
  const next = [...without(rows, 'Fixture Hamlet 20'), geo(9300010, 'Race Newcomer', '', 6.95, -1.35, 'PPL', 10)];
  const { run, overview } = await check(next);
  assert.deepEqual([run.status, run.automatic, run.reasons.whole], ['ready', false, 'check']);
  assert.equal(await placeOf('Race Newcomer'), undefined);
  assert.equal((await placeOf('Fixture Hamlet 20')).status, 'approved');
  assert.equal(overview.runs.filter((r: any) => r.status === 'ready').length, 1);
  await sql.query('DROP TRIGGER test_race ON places');
  // The next check tries again by itself.
  const retry = await check(next);
  assert.deepEqual([retry.run.automatic, retry.waiting], [true, null]);
  rows = next;
});

test('far more than in a normal week waits, and so do the first places of a country', async () => {
  // 25 places gone is more than 20 and more than one in a hundred.
  const cut = without(rows, ...Array.from({ length: 25 }, (_, i) => `Fixture Hamlet ${i + 30}`));
  const { waiting } = await check(cut);
  assert.deepEqual(waiting.reasons.held, { many: 25 });
  assert.equal((await placeOf('Fixture Hamlet 30')).status, 'approved');
  // A source that lost most of its places fails; what waited still waits.
  setFiles(rows.slice(0, 5), []);
  await sql.query("UPDATE place_import_runs SET created_at=created_at-interval '8 days'");
  const failed = await database.transaction((c: any) => queueWeeklyPlacesImport(c));
  await assert.rejects(stagePlacesImport(database as any, fetcher as any, failed!), /under half/);
  assert.equal((await one('SELECT status FROM place_import_runs WHERE id=$1', [waiting.id])).status, 'ready');
  // The source is whole again: nothing waits any more.
  await sql.query("DELETE FROM place_import_runs WHERE id=$1", [failed]);
  assert.equal((await check(rows)).waiting, null);
  await places.saveSettings(admin, { countries: ['GH', 'TG'], broadPopulation: 1_000_000, weekly: true });
  const togo = ['Togoville', 'Kpalime Test'].map((name, i) => geo(9400000 + i, name, '', 6.2 + i, 1.4, 'PPL', 900).replace('\tGH\t', '\tTG\t'));
  const first = await check(rows, cscRows, { TG: togo });
  assert.deepEqual(first.waiting.reasons.held, { country: 2 });
  await places.decide(admin, first.waiting.id, 'activate');
  const second = await check(rows, cscRows, { TG: [...togo, geo(9400009, 'Later Togo Town', '', 8.4, 1.1, 'PPL', 900).replace('\tGH\t', '\tTG\t')] });
  assert.deepEqual([second.run.automatic, second.run.counts.add, second.waiting], [true, 1, null]);
  await places.saveSettings(admin, { countries: ['GH'], broadPopulation: 1_000_000, weekly: true });
});

test('switched off, every import waits as before', async () => {
  await places.saveSettings(admin, { countries: ['GH'], broadPopulation: 1_000_000, weekly: true, automatic: false });
  const next = [...rows, geo(9300020, 'Waits For Staff', '', 6.97, -1.4, 'PPL', 10)];
  const { run } = await check(next);
  assert.deepEqual([run.status, run.reasons.whole], ['ready', 'off']);
  await places.saveSettings(admin, { countries: ['GH'], broadPopulation: 1_000_000, weekly: true });
  assert.equal((await check(next)).run.automatic, true);
  rows = next;
});

test('the schedule starts again after a release dropped a check or the worker stopped in one', async () => {
  const queue = () => database.transaction((c: any) => queueWeeklyPlacesImport(c));
  assert.equal(await queue(), null, 'checked less than a week ago');
  await sql.query("UPDATE place_import_runs SET created_at=created_at-interval '8 days'");
  const id = await queue();
  await sql.query("UPDATE place_import_runs SET status='discarded',decided_at=now() WHERE id=$1", [id]);
  const next = await queue();
  assert.ok(next);
  assert.equal(await queue(), null, 'one at a time');
  await sql.query("UPDATE jobs SET status='failed' WHERE kind='places-import'");
  await sql.query("UPDATE place_import_runs SET created_at=now()-interval '2 days' WHERE id=$1", [next]);
  assert.ok(await queue());
  assert.equal((await one('SELECT status FROM place_import_runs WHERE id=$1', [next])).status, 'failed');
});
