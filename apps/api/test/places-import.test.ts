import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { gzipSync, strToU8, zipSync } from 'fflate';
import { buildCandidates, csvFields, parsePlacesSettings, stagePlacesImport, CSC_CITIES_URL, GEONAMES_BASE, OPEN_PLACES_BASE } from '../dist/places/places-import.js';
import { PlacesAdminService, queueWeeklyPlacesImport } from '../dist/places/places-admin.service.js';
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
  await places.saveSettings(admin, { countries: ['GH'], broadPopulation: 1_000_000, weekly: true, automatic: false });
});
after(async () => { await pg.close(); });

test('CSV fields keep quoted commas and doubled quotes', () => {
  assert.deepEqual(csvFields('1,"Kokrobite, Beach","say ""hi""",x'), ['1', 'Kokrobite, Beach', 'say "hi"', 'x']);
});

test('candidates keep populated places only, mark big cities broad and merge CSC twins', async () => {
  setFiles(baseRows);
  const list = await buildCandidates(fetcher as any, { countries: ['GH'], broadPopulation: 1_000_000, weekly: true, automatic: false });
  const names = list.map((c: any) => c.name);
  assert.ok(names.includes('Osu') && names.includes('Kokrobite, Beach') && names.includes('Nyamekrom Test Village'));
  assert.ok(!names.includes('Old Fort Ruins') && !names.includes('Greater Accra') && !names.includes('Ashanti') && !names.includes('Lagos'));
  assert.equal(list.find((c: any) => c.name === 'Accra').fine, false);
  const osu = list.find((c: any) => c.name === 'Osu');
  assert.deepEqual(osu.also, [{ source: 'countrystatecity', sourceId: '1' }]);
  assert.equal(osu.parent, 'Accra');
  assert.deepEqual(list.find((c: any) => c.name === 'Accra').aliases, ['Akra', 'Nkran']);
});

test('a weekly import is staged, activated by staff, searchable, and can be rolled back (M-092)', async () => {
  setFiles(baseRows);
  await assert.rejects(places.requestImport(member), /admin role/);
  const runId = await database.transaction((c: any) => queueWeeklyPlacesImport(c));
  assert.ok(runId);
  assert.equal(await database.transaction((c: any) => queueWeeklyPlacesImport(c)), null);
  await stagePlacesImport(database as any, fetcher as any, runId);
  let overview = await places.overview(admin);
  const run = overview.runs.find((r: any) => r.id === runId);
  assert.equal(run.status, 'ready');
  assert.ok(run.counts.add > 100);
  // The curated Osu and Accra rows are matched, not duplicated: they gain coordinates.
  assert.ok(run.counts.update >= 2);
  const before = (await content.searchPlaces({ q: 'Nyamekrom', countryCode: 'GH' })).items.length;
  assert.equal(before, 0);
  await places.decide(admin, runId, 'activate');
  assert.equal((await content.searchPlaces({ q: 'Nyamekrom', countryCode: 'GH' })).items[0].name, 'Nyamekrom Test Village');
  assert.equal((await content.searchPlaces({ q: 'Kokrobite beach', countryCode: 'GH' })).items.some((p: any) => p.name.startsWith('Kokrobite')), true);
  const osu = await sql.query("SELECT latitude,aliases FROM places WHERE source='matlao-catalogue' AND name='Osu' AND country_code='GH'");
  assert.equal(osu.rows.length, 1);
  assert.ok(Math.abs(osu.rows[0].latitude - 5.556) < 0.001);
  assert.ok(osu.rows[0].aliases.includes('Christiansborg'));
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM places WHERE name='Osu' AND status='approved' AND country_code='GH'")).rows[0].n, 1);
  // Accra stays broad and is never offered as a place.
  assert.equal((await content.searchPlaces({ q: 'Accra', countryCode: 'GH' })).items.some((p: any) => p.name === 'Accra'), false);

  // Use my location finds the nearest place from the catalogue.
  const near = await content.nearbyPlaces({ latitude: 5.5562, longitude: -0.181 });
  assert.equal(near.items[0].name, 'Osu');
  assert.ok(near.items[0].distanceMeters < 200);
  assert.equal(near.countryCode, 'GH');
  assert.deepEqual((await content.nearbyPlaces({ latitude: -60, longitude: 10 })).items, []);
  await assert.rejects(content.nearbyPlaces({ latitude: 'x', longitude: 1 }), /could not be read/);

  // Rollback retires what the run added and restores what it changed.
  overview = await places.overview(admin);
  assert.equal(overview.runs.find((r: any) => r.id === runId).canRollBack, true);
  await places.decide(admin, runId, 'rollback');
  assert.equal((await content.searchPlaces({ q: 'Nyamekrom', countryCode: 'GH' })).items.length, 0);
  assert.equal((await sql.query("SELECT latitude FROM places WHERE source='matlao-catalogue' AND name='Osu' AND country_code='GH'")).rows[0].latitude, null);
});

test('a later import retires places a source dropped, keeps staff corrections, and refuses a shrunken source', async () => {
  setFiles(baseRows);
  let runId = await places.requestImport(admin).then((r: any) => r.run.id);
  await assert.rejects(places.requestImport(admin), /already running/);
  await stagePlacesImport(database as any, fetcher as any, runId);
  await places.decide(admin, runId, 'activate');
  await sql.query("UPDATE places SET name='Abelenkpe Corrected',staff_locked=true WHERE name='Abelenkpe'");
  // Next week the village is gone from GeoNames.
  setFiles(baseRows.filter((row) => !row.includes('Nyamekrom')));
  runId = await places.requestImport(admin).then((r: any) => r.run.id);
  await stagePlacesImport(database as any, fetcher as any, runId);
  const overview = await places.overview(admin);
  assert.equal(overview.runs.find((r: any) => r.id === runId).counts.retire, 1);
  await places.decide(admin, runId, 'activate');
  assert.equal((await sql.query("SELECT status FROM places WHERE name='Nyamekrom Test Village'")).rows[0].status, 'retired');
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM places WHERE name='Abelenkpe Corrected' AND status='approved'")).rows[0].n, 1);
  // A source that suddenly returns under half its places stages nothing.
  setFiles(baseRows.slice(0, 5), []);
  runId = await places.requestImport(admin).then((r: any) => r.run.id);
  await assert.rejects(stagePlacesImport(database as any, fetcher as any, runId), /under half/);
  assert.equal((await places.overview(admin)).runs.find((r: any) => r.id === runId).status, 'failed');
});

test('a missing place can carry an approximate pin, rounded to about 100 m', async () => {
  const made = await content.requestPlace(member, { name: 'Pinned lane', parentName: 'Osu', countryCode: 'GH', pin: { latitude: 5.556789, longitude: -0.181234 } });
  const row = await sql.query('SELECT pin_latitude,pin_longitude FROM place_requests WHERE id=$1', [made.request!.id]);
  assert.deepEqual(row.rows[0], { pin_latitude: 5.557, pin_longitude: -0.181 });
  await assert.rejects(content.requestPlace(member, { name: 'Bad pin lane', parentName: 'Osu', countryCode: 'GH', pin: { latitude: 99, longitude: 0 } }), /pin could not be read/);
});

test('staff merge an approved duplicate place; its source mapping and name move to the kept place (M-102)', async () => {
  const kept = randomUUID(); const extra = randomUUID(); const elsewhere = randomUUID(); const far = randomUUID();
  await sql.query(`INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status,source,latitude,longitude) VALUES
    ($1,'Dupliko','Accra','Greater Accra','GH','neighbourhood',true,'approved','matlao-catalogue',5.61,-0.19),
    ($2,'Dupliko','Accra, Greater Accra',NULL,'GH','neighbourhood',true,'approved','staff_review',NULL,NULL),
    ($3,'Dupliko','Kumasi','Ashanti','GH','neighbourhood',true,'approved','geonames',6.69,-1.62),
    ($4,'Dupliko','Tamale','Northern','GH','neighbourhood',true,'approved','geonames',9.4,-0.84)`, [kept, extra, elsewhere, far]);
  await sql.query("INSERT INTO place_sources(source,source_id,place_id) VALUES('geonames','dupliko-test',$1)", [extra]);
  const listed = (await places.duplicates(admin, 'GH')).pairs.filter((pair) => pair.places[0].name === 'Dupliko');
  // Accra twins pair up (same parent, one without a position); Kumasi and Tamale are far apart and listed with neither.
  assert.equal(listed.length, 1);
  assert.deepEqual(new Set(listed[0].places.map((place) => place.id)), new Set([kept, extra]));
  await assert.rejects(places.duplicates(member, 'GH'), /admin role/);
  await assert.rejects(places.merge(admin, extra, { intoPlaceId: extra }), /two different places/);
  const result = await places.merge(admin, extra, { intoPlaceId: kept });
  assert.equal(result.into, kept);
  const after = (await sql.query('SELECT status,replaced_by_id FROM places WHERE id=$1', [extra])).rows[0];
  assert.deepEqual(after, { status: 'merged', replaced_by_id: kept });
  assert.equal((await sql.query('SELECT place_id FROM place_sources WHERE source_id=$1', ['dupliko-test'])).rows[0].place_id, kept);
  await assert.rejects(places.merge(admin, extra, { intoPlaceId: kept }), /already merged/);
  const search = await content.searchPlaces({ q: 'dupliko accra', countryCode: 'GH' } as any);
  assert.deepEqual(search.items.map((place: any) => place.id), [kept]);
  assert.equal((await places.duplicates(admin, 'GH')).pairs.filter((pair) => pair.places[0].name === 'Dupliko').length, 0);
});

test('staff can say two same-named places are different, and they stop being listed (M-102)', async () => {
  const a = randomUUID(); const b = randomUUID();
  await sql.query(`INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source,latitude,longitude) VALUES
    ($1,'Twinsville','Ho','GH','village',true,'approved','geonames',6.6,0.47),($2,'Twinsville','Ho','GH','village',true,'approved','geonames',6.62,0.48)`, [a, b]);
  const pairs = async () => (await places.duplicates(admin, 'GH')).pairs.filter((pair) => pair.places[0].name === 'Twinsville');
  assert.equal((await pairs()).length, 1);
  await places.dismissDuplicate(admin, { placeId: b, otherPlaceId: a });
  assert.equal((await pairs()).length, 0);
});

test('an import does not copy our own places when a source lists them twice; nearby twins become one place (M-102)', async () => {
  await sql.query(`INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status,source) VALUES
    ($1,'Copyville','Greater Accra','Greater Accra','GH','town',true,'approved','matlao-catalogue')`, [randomUUID()]);
  setFiles([...baseRows,
    geo(9200001, 'Copyville', '', 5.70, -0.30, 'PPL', 2000), geo(9200002, 'Copyville', '', 5.72, -0.30, 'PPLX', 0),
    geo(9200003, 'Newtwin', '', 5.90, -0.50, 'PPL', 900), geo(9200004, 'Newtwin', '', 5.91, -0.50, 'PPLX', 0)]);
  const runId = await places.requestImport(admin).then((r: any) => r.run.id);
  await stagePlacesImport(database as any, fetcher as any, runId);
  await places.decide(admin, runId, 'activate');
  const count = async (name: string) => (await sql.query(
    `SELECT p.source,(SELECT count(*)::int FROM place_sources s WHERE s.place_id=p.id AND s.source='geonames') AS mapped
     FROM places p WHERE p.name=$1 AND p.status='approved' AND p.country_code='GH'`, [name])).rows;
  assert.deepEqual(await count('Copyville'), [{ source: 'matlao-catalogue', mapped: 2 }]);
  assert.deepEqual(await count('Newtwin'), [{ source: 'geonames', mapped: 2 }]);
});

test('one click merges the copies an earlier import made of our own places (M-102)', async () => {
  const ours = randomUUID(); const copy = randomUUID(); const twinA = randomUUID(); const twinB = randomUUID();
  await sql.query(`INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status,source,latitude,longitude) VALUES
    ($1,'Copyola','Kumasi','Ashanti','GH','neighbourhood',true,'approved','matlao-catalogue',6.70,-1.60),
    ($2,'Copyola','Kumasi','Ashanti','GH','neighbourhood',true,'approved','geonames',6.71,-1.60),
    ($3,'Twinola','Ho','Volta','GH','village',true,'approved','geonames',6.60,0.47),
    ($4,'Twinola','Ho','Volta','GH','village',true,'approved','geonames',6.61,0.47)`, [ours, copy, twinA, twinB]);
  await sql.query("INSERT INTO place_sources(source,source_id,place_id) VALUES('geonames','copyola-test',$1)", [copy]);
  await assert.rejects(places.mergeImportedCopies(member, { countryCode: 'GH' }), /admin role/);
  const result = await places.mergeImportedCopies(admin, { countryCode: 'GH' });
  assert.ok(result.merged >= 1);
  assert.deepEqual((await sql.query('SELECT status,replaced_by_id FROM places WHERE id=$1', [copy])).rows[0], { status: 'merged', replaced_by_id: ours });
  assert.equal((await sql.query("SELECT place_id FROM place_sources WHERE source_id='copyola-test'")).rows[0].place_id, ours);
  // Two imported places are left for staff to judge.
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM places WHERE name='Twinola' AND status='approved'")).rows[0].n, 2);
});

test('M-129: worldwide adds towns of 1,000+ in every other country, once, without touching detailed countries', async () => {
  assert.equal(parsePlacesSettings({ countries: ['GH'] }).worldwide, false, 'off unless an admin turns it on');
  const world = (id: number, name: string, country: string, lat: number, lng: number, code: string, population: number) =>
    [id, name, name, '', lat, lng, 'P', code, country, '', 'ENG', '', '', '', population, '', '', 'Europe/London', '2026-12-01'].join('\t');
  setFiles(baseRows);
  files[GEONAMES_BASE + 'admin1CodesASCII.txt'] += 'GB.ENG\tEngland\tEngland\t6269131\n';
  files[GEONAMES_BASE + 'cities1000.zip'] = zipSync({ 'cities1000.txt': strToU8([
    world(8800001, 'Peckham', 'GB', 51.47, -0.069, 'PPLX', 71_552),
    world(8800002, 'London', 'GB', 51.5085, -0.1257, 'PPLC', 8_961_989),
    world(8800003, 'Accra Copy In World File', 'GH', 5.55, -0.2, 'PPL', 5_000),
  ].join('\n') + '\n') });
  await places.saveSettings(admin, { countries: ['GH'], broadPopulation: 1_000_000, weekly: true, worldwide: true, automatic: false });
  const stage = async () => {
    const runId = randomUUID();
    await sql.query("INSERT INTO place_import_runs(id,status,countries) VALUES($1,'running','{}')", [runId]);
    await stagePlacesImport(database as any, fetcher as any, runId);
    return runId;
  };
  const first = await stage();
  const run = (await sql.query('SELECT status,countries,sources FROM place_import_runs WHERE id=$1', [first])).rows[0];
  assert.equal(run.status, 'ready');
  assert.deepEqual(run.countries, ['GB', 'GH']);
  assert.equal(run.sources['geonames:cities1000'].rows, 2, 'the Ghana row in the world file is left to the detailed import');
  await places.decide(admin, first, 'activate');
  const peckham = (await content.searchPlaces({ q: 'Peckham', countryCode: 'GB' })).items;
  assert.equal(peckham[0].name, 'Peckham');
  assert.equal((await content.searchPlaces({ q: 'London', countryCode: 'GB' })).items.some((p: any) => p.name === 'London'), false, 'a big city stays broad');
  // The next run matches what it added instead of adding it again.
  const second = await stage();
  const adds = (await sql.query("SELECT count(*)::int AS n FROM place_import_changes c WHERE c.run_id=$1 AND c.action='add' AND c.data->>'country'='GB'", [second])).rows[0].n;
  assert.equal(adds, 0);
  await sql.query("UPDATE place_import_runs SET status='discarded' WHERE id=$1", [second]);
  await places.saveSettings(admin, { countries: ['GH'], broadPopulation: 1_000_000, weekly: true, automatic: false });
});

test('M-171: the CETECH open places list joins places we have and adds the rest; a missing file changes nothing', async () => {
  const open = (id: string, name: string, aliases: string, lat: number, lng: number, code: string, ids: string, status: string) =>
    [id, name, name, aliases, lat, lng, code === 'ADM1' ? 'A' : 'P', code, 'GH', '', 'AA', '', '', '', '0', '', '', '', '2026-12-23', ids, status].join('\t');
  const pack = (rows: string[]) => zipSync({ 'GH.txt': strToU8([open('GH-AA', 'Greater Accra', '', 0, 0, 'ADM1', '', ''), ...rows].join('\n') + '\n'), 'LICENCE.md': strToU8('ODbL') });
  const rows = [
    open('GH-AA-1', 'Nyamekrom Openname', 'Nyame Kurom', 6.2, -1.1, 'PPL', '9000003', 'draft'),
    open('GH-AA-2', 'Abelenkpe', 'Abelemkpe', 5.601, -0.2, 'PPLX', '', 'supported'),
    open('GH-AA-3', 'Openville Test', 'Open Town', 5.9, -0.3, 'PPLX', '', 'confirmed'),
    open('GH-AA-4', 'Doubtful Test', '', 5.95, -0.3, 'PPL', '', 'needs_check'),
  ];
  const run = async () => {
    const runId = randomUUID();
    await sql.query("INSERT INTO place_import_runs(id,status,countries) VALUES($1,'running','{}')", [runId]);
    await stagePlacesImport(database as any, fetcher as any, runId);
    await places.decide(admin, runId, 'activate');
    return (await sql.query('SELECT sources FROM place_import_runs WHERE id=$1', [runId])).rows[0].sources;
  };
  const named = async (q: string) => (await content.searchPlaces({ q, countryCode: 'GH' })).items.map((p: any) => `${p.name}, ${p.regionName}`);
  await sql.query("UPDATE place_import_runs SET status='discarded' WHERE status IN ('ready','running')");
  setFiles(baseRows);
  files[OPEN_PLACES_BASE + 'GH.zip'] = pack(rows);
  assert.deepEqual((await run())['cetech-open-places:GH'], { url: OPEN_PLACES_BASE + 'GH.zip', rows: 4 });
  assert.deepEqual(await named('Nyame Kurom'), ['Nyamekrom Test Village, Greater Accra'], 'joined by its GeoNames id');
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM places WHERE name IN ('Nyamekrom Openname','Doubtful Test')")).rows[0].n, 0);
  assert.equal((await named('Abelemkpe')).length, 1, 'joined by its name close by');
  assert.deepEqual(await named('Open Town'), ['Openville Test, Greater Accra']);
  assert.equal((await sql.query("SELECT source_license FROM places WHERE name='Openville Test'")).rows[0].source_license, 'ODbL 1.0, CETECH open places, © OpenStreetMap contributors');
  // The file is gone for a week: what it gave stays. It is back without one place: that one is retired.
  setFiles(baseRows);
  assert.equal((await run())['cetech-open-places:GH'].missing, true);
  assert.equal((await named('Openville Test')).length, 1);
  // A broken or empty file is a missing one.
  files[OPEN_PLACES_BASE + 'GH.zip'] = pack(rows).slice(0, 60);
  assert.equal((await run())['cetech-open-places:GH'].missing, true);
  assert.equal((await named('Openville Test')).length, 1);
  files[OPEN_PLACES_BASE + 'GH.zip'] = pack(rows.slice(0, 2));
  await run();
  assert.equal((await named('Openville Test')).length, 0);
});

test('M-171: a record that moves to a country in another portion keeps its place, and the portions agree', async () => {
  const world = (id: number, name: string, country: string, lat: number, lng: number) =>
    [id, name, name, '', lat, lng, 'P', 'PPL', country, '', '07', '', '', '', 2000, '', '', '', '2026-12-01'].join('\t');
  await sql.query("UPDATE place_import_runs SET status='discarded' WHERE status IN ('ready','running')");
  await places.saveSettings(admin, { countries: ['GH', 'TG'], broadPopulation: 1_000_000, weekly: true, automatic: false });
  const many = Array.from({ length: 25_100 }, (_, i) => geo(9500000 + i, `Portion Hamlet ${i}`, '', 5 + (i % 500) / 100, -3 + Math.floor(i / 500) / 20, 'PPL', 100));
  const run = async (gh: string[], tg: string[]) => {
    setFiles([...baseRows, ...gh, ...many]);
    files[GEONAMES_BASE + 'TG.zip'] = zipSync({ 'TG.txt': strToU8(tg.join('\n') + '\n') });
    const runId = randomUUID();
    await sql.query("INSERT INTO place_import_runs(id,status,countries) VALUES($1,'running','{}')", [runId]);
    await stagePlacesImport(database as any, fetcher as any, runId);
    await places.decide(admin, runId, 'activate');
    return (await sql.query('SELECT counts FROM place_import_runs WHERE id=$1', [runId])).rows[0].counts;
  };
  await run([world(777, 'Borderville', 'GH', 6.1, 1.19)], [world(778, 'Other Side', 'TG', 6.2, 1.25)]);
  const before = (await sql.query("SELECT place_id FROM place_sources WHERE source='geonames' AND source_id='777'")).rows[0].place_id;
  // Its second record, which the source has dropped, does not take the place away either.
  await sql.query("INSERT INTO place_sources(source,source_id,place_id,source_version) VALUES('geonames','779',$1,'old')", [before]);
  const counts = await run([], [world(778, 'Other Side', 'TG', 6.2, 1.25), world(777, 'Borderville', 'TG', 6.1, 1.19)]);
  assert.deepEqual([counts.add, counts.retire], [0, 0]);
  assert.deepEqual((await sql.query("SELECT p.id,p.status FROM place_sources s JOIN places p ON p.id=s.place_id WHERE s.source='geonames' AND s.source_id='777'")).rows, [{ id: before, status: 'approved' }]);
  await places.saveSettings(admin, { countries: ['GH'], broadPopulation: 1_000_000, weekly: true, automatic: false });
});
