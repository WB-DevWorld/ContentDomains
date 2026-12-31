import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { activateRun, assignParents, diffCandidates, rollbackRun } from '../dist/places/places-import.js';
import { ContentService } from '../dist/content/content.service.js';

// M-223, third part: the owner's answers about eighteen Accra places, tried on a database as staging had it.
const FILE = '0181_accra_place_names.sql';
const dir = new URL('../migrations/', import.meta.url);
const wrap = (connection: any) => ({ query: async (sql: string, params: unknown[] = []) => { const r = await connection.query(sql, params); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }; } });
async function database(upTo: (name: string) => boolean) {
  const pg = new PGlite();
  for (const file of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n) && upTo(n)).sort()) await pg.exec(await readFile(new URL(file, dir), 'utf8'));
  return pg;
}
let pg: PGlite; let sql: ReturnType<typeof wrap>; let content: ContentService; let migration = '';
const scalar = async (text: string, params: unknown[] = []) => Object.values((await sql.query(text, params)).rows[0] as object)[0];
const owner = randomUUID(); const collection = randomUUID(); const identity = randomUUID(); const run = randomUUID();

// What GeoNames calls them, its id and the position.
const IMPORTED: [string, string, number, number][] = [
  ['Ajiringano', '2305280', 5.645786, -0.134029], ['Dome', '2301639', 5.655423, -0.232884], ['East Legon Residential Area', '8541925', 5.63548, -0.161716],
  ['La Bawalshie', '2303306', 5.642932, -0.165361], ['West Legon Residential', '8541924', 5.650963, -0.210203], ['Mepeasm', '2297863', 5.649442, -0.163829],
  ['North Dzorwulu Residential Area', '8456985', 5.619851, -0.195065], ['Parakuo Estates', '8456986', 5.640634, -0.227477], ['Okpoi Gonno', '11239674', 5.62737, -0.108607],
  ['Otinshi', '2296240', 5.65, -0.13333], ['Ayido', '2303580', 5.63333, -0.2], ['Okoman', '2296374', 5.64047, -0.214832], ['Tesa', '2294668', 5.63821, -0.139931],
  ['Anumle', '2304495', 5.64089, -0.21749], ['Nkwantanang', '2297208', 5.68333, -0.16667], ['North Legon', '10281466', 5.670448, -0.181634],
  ['Papao', '2296102', 5.664341, -0.201434], ['Industrial Area', '8456993', 5.63935, -0.12423],
];
const CONFIRMED = ['Adjiringanor', 'Anumle', 'Ayido', 'Dome', 'East Legon', 'La Bawaleshie', 'Mempeasem', 'Nkwantanang', 'North Dzorwulu', 'North Legon', 'Oko', 'Okpoi Gonno', 'Otinshi', 'Papao', 'Parakuo Estate', 'Tesa', 'West Legon'];
const ids: Record<string, string> = {}; const posts: Record<string, string> = {}; const services: Record<string, string> = {};
const gaSouth = randomUUID(); const gaWest = randomUUID(); const paraku = randomUUID(); const volta = randomUUID();

async function use(name: string, place: string) {
  posts[name] = randomUUID(); services[name] = randomUUID();
  await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,narration_asset_id,status,published_at)
    VALUES($1,$2,$3,'x',$4,$5,'Look',$6,'published',now())`, [posts[name], owner, posts[name], collection, place, randomUUID()]);
  await sql.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES($1,$2,$3,'x','service',$4,'Hair',$5)`, [services[name], owner, services[name], name, place]);
  await sql.query('INSERT INTO offering_areas(offering_id,place_id) VALUES($1,$2)', [services[name], place]);
}
async function importLike(db: ReturnType<typeof wrap>) {
  for (const [name, source, latitude, longitude] of IMPORTED) {
    const id = randomUUID(); if (db === sql) ids[name] = id;
    await db.query(`INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status,source,source_id,latitude,longitude)
      VALUES($1,$2,'Medina Estates','Greater Accra','GH','village',true,'approved','geonames',$3,$4,$5)`, [id, name, source, latitude, longitude]);
    await db.query("INSERT INTO place_sources(source,source_id,place_id) VALUES('geonames',$1,$2)", [source, id]);
  }
}
before(async () => {
  pg = await database((n) => n < FILE); sql = wrap(pg); content = new ContentService({ ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(wrap(tx))) } as any);
  migration = await readFile(new URL(FILE, dir), 'utf8');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Nasira Hair','Max')", [owner]);
  await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://identity.example.test','n',$2,'Nasira Hair')", [identity, owner]);
  await sql.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Work')", [collection, owner]);
  await importLike(sql);
  await sql.query(`INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status,source,source_id,latitude,longitude) VALUES
    ($1,'Okoman','Buduburam','Greater Accra','GH','village',true,'approved','geonames','11675581',5.646624,-0.470738),
    ($2,'Dome','Amasaman','Greater Accra','GH','village',true,'approved','geonames','2301638',5.72106,-0.36623),
    ($3,'Paraku Estate','Accra','Greater Accra','GH','village',true,'approved','cetech-open-places','GH-AA-00371',5.716782,-0.202866),
    ($4,'Dome','Ho','Volta','GH','village',true,'approved','geonames','2301634',6.62127,0.44259),
    (gen_random_uuid(),'North Industrial Area','Accra','Greater Accra','GH','village',true,'approved','geonames','8457208',5.580374,-0.224077)`, [gaSouth, gaWest, paraku, volta]);
  await sql.query("INSERT INTO place_import_runs(id,status,countries,decided_at) VALUES($1,'active','{GH}',now())", [run]);
  await sql.query(`INSERT INTO place_import_changes(run_id,position,action,place_id,data,before) VALUES($1,0,'add',$2,'{}',null)`, [run, ids.Mepeasm]);
  await sql.query('SET session_replication_role = replica'); // media files are not part of this test
  for (const [name] of IMPORTED) if (name !== 'Industrial Area') await use(name, ids[name]!);
  await use('Ga South', gaSouth); await use('Ga West', gaWest); await use('Paraku', paraku);
  await use('East Legon', await scalar("SELECT id FROM places WHERE name='East Legon'") as string);
  await sql.query('INSERT INTO offering_areas(offering_id,place_id) VALUES($1,$2)', [services['East Legon'], ids['East Legon Residential Area']]); // names both
  await sql.query('INSERT INTO post_drafts(account_id,generation,version,place_id) VALUES($1,$2,1,$3)', [owner, randomUUID(), ids['La Bawalshie']]);
  await sql.query('SET session_replication_role = origin');
});
after(async () => { await pg.close(); });

const own = async (db = sql) => (await db.query(`SELECT name,aliases,parent_name,status,staff_locked,latitude IS NOT NULL AS placed FROM places
  WHERE country_code='GH' AND status='approved' AND name=ANY($1) AND parent_name='Accra' ORDER BY name`, [CONFIRMED])).rows as any[];

test('every answer is carried out, and no post, service or draft loses its place', async () => {
  const total = 'SELECT (SELECT count(*)::int FROM posts) AS posts,(SELECT count(*)::int FROM content_offerings) AS offers,(SELECT count(DISTINCT offering_id)::int FROM offering_areas) AS areas,(SELECT count(*)::int FROM place_sources) AS sources';
  const start = (await sql.query(total)).rows[0];
  await pg.exec(migration);
  assert.deepEqual((await sql.query(total)).rows[0], start);
  const places = await own();
  assert.deepEqual(places.map((p) => p.name), CONFIRMED);
  assert.ok(places.every((p) => p.staff_locked && p.placed));
  const aliases = Object.fromEntries(places.map((p) => [p.name, p.aliases]));
  assert.deepEqual(aliases['La Bawaleshie'], ['Bawaleshie', 'La Bawalshie', 'Bawaleshi']);
  assert.deepEqual(aliases['Parakuo Estate'], ['Parakuo Estates']);
  assert.deepEqual(aliases.Oko, ['Okoman']);
  assert.equal(await scalar("SELECT count(*)::int FROM places WHERE status='approved' AND parent_name='Medina Estates'"), 0);
  // Everything that was at an imported copy is now at a place that is in use, of the confirmed name.
  const now = (await sql.query(`SELECT count(*)::int AS n FROM posts p JOIN places l ON l.id=p.place_id WHERE l.status='approved' AND l.name=ANY($1) AND l.parent_name='Accra'`, [CONFIRMED])).rows[0] as any;
  assert.equal(now.n, 18);
  assert.equal(await scalar("SELECT count(*)::int FROM offering_areas a JOIN places l ON l.id=a.place_id WHERE l.status<>'approved'"), 0);
  assert.equal(await scalar("SELECT l.name FROM post_drafts d JOIN places l ON l.id=d.place_id"), 'La Bawaleshie');
  assert.equal(await scalar("SELECT count(*)::int FROM place_moves WHERE reason='M-223 Accra names' AND item='post'"), 17);
  await pg.exec(migration); // a second run changes nothing
  assert.deepEqual(await own(), places);
  assert.equal(await scalar("SELECT count(*)::int FROM place_moves WHERE reason='M-223 Accra names' AND item='post'"), 17);
});

test('places that only share a name stay as they are', async () => {
  for (const [id, name, parent, post] of [[gaSouth, 'Okoman', 'Buduburam', 'Ga South'], [gaWest, 'Dome', 'Amasaman', 'Ga West'], [paraku, 'Paraku Estate', 'Accra', 'Paraku']] as const) {
    assert.deepEqual((await sql.query('SELECT name,parent_name,status FROM places WHERE id=$1', [id])).rows[0], { name, parent_name: parent, status: 'approved' });
    assert.equal(await scalar('SELECT place_id FROM posts WHERE id=$1', [posts[post]]), id);
  }
  assert.equal(await scalar('SELECT status FROM places WHERE id=$1', [volta]), 'approved');
});

test('Industrial Area can no longer be chosen; the real ones can', async () => {
  assert.equal(await scalar('SELECT status FROM places WHERE id=$1', [ids['Industrial Area']]), 'retired');
  const offered = (await content.searchPlaces({ q: 'Industrial Area', countryCode: 'GH' })).items.map((p: any) => p.name);
  assert.ok(!offered.includes('Industrial Area'), offered.join(', '));
  for (const name of ['North Industrial Area', 'Tema Industrial Area']) assert.ok(offered.includes(name), name);
});

test('the old spellings still find the place and its posts', async () => {
  for (const [typed, name] of [['Ajiringano', 'Adjiringanor'], ['Bawaleshie', 'La Bawaleshie'], ['La Bawalshie', 'La Bawaleshie'], ['Mepeasm', 'Mempeasem'], ['Parakuo Estates', 'Parakuo Estate'], ['East Legon Residential', 'East Legon']] as const) {
    const offered = (await content.searchPlaces({ q: typed, countryCode: 'GH' })).items.filter((p: any) => p.regionName === 'Greater Accra').map((p: any) => p.name);
    assert.equal(offered[0], name, typed);
    assert.ok(!offered.slice(1).includes(typed), typed);
  }
  for (const area of ['Mepeasm', 'Mempeasem']) assert.deepEqual((await content.searchPublic({ area })).items.map((p: any) => p.id), [posts.Mepeasm], area);
});

const settings = { countries: ['GH'], broadPopulation: 1_000_000, weekly: true, worldwide: false };
const candidates = () => IMPORTED.map(([name, sourceId, latitude, longitude]) => ({ source: 'geonames', sourceId, also: [], name, aliases: [], country: 'GH', region: 'Greater Accra', parent: 'Medina Estates', latitude, longitude, population: null, kind: 'village', fine: true }));

test('the next import does not bring the old names back, nor does rolling one back', async () => {
  const changes = await diffCandidates(sql as any, settings, candidates() as any);
  assert.deepEqual(changes.filter((c: any) => c.action === 'add' || Object.keys(c.data).some((key) => key !== 'mappings')), []);
  await pg.transaction((tx) => rollbackRun(wrap(tx) as any, run, identity));
  assert.equal(await scalar('SELECT status FROM places WHERE id=$1', [ids.Mepeasm]), 'merged');
  assert.deepEqual((await own()).map((p) => p.name), CONFIRMED);
});

test('where nothing was imported yet, the first import joins the confirmed places', async () => {
  const fresh = await database((n) => n <= FILE); const db = wrap(fresh);
  assert.deepEqual((await own(db)).map((p) => p.name), CONFIRMED);
  const first = [...candidates(), { ...candidates().find((c) => c.name === 'Okoman')!, sourceId: '11675581', latitude: 5.646624, longitude: -0.470738 }];
  const changes = await diffCandidates(db as any, settings, first as any);
  assert.deepEqual(changes.filter((c: any) => c.action === 'add').map((c: any) => [c.data.name, c.data.latitude]), [['Okoman', 5.646624]], 'only the Okoman in Ga South is new');
  const staged = randomUUID();
  await db.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Staff','Free')", [owner]);
  await db.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://identity.example.test','n',$2,'Staff')", [identity, owner]);
  await db.query("INSERT INTO place_import_runs(id,status,countries) VALUES($1,'ready','{GH}')", [staged]);
  for (const [position, c] of changes.entries()) await db.query('INSERT INTO place_import_changes(run_id,position,action,place_id,data,before) VALUES($1,$2,$3,$4,$5,$6)', [staged, position, c.action, c.placeId, JSON.stringify(c.data), c.before && JSON.stringify(c.before)]);
  await fresh.transaction((tx) => activateRun(wrap(tx) as any, staged, identity));
  assert.deepEqual((await own(db)).map((p) => p.name), CONFIRMED);
  assert.equal((await db.query("SELECT 1 FROM places WHERE name='Industrial Area' AND status='approved'")).rows.length, 0);
  await fresh.close();
});

test('an "Industrial Area" in use stays, a name staff gave stays, and a waiting import is dropped', async () => {
  const other = await database((n) => n < FILE); const db = wrap(other);
  await importLike(db);
  await db.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Kojo','Free')", [owner]);
  await db.query('INSERT INTO post_drafts(account_id,generation,version,place_id) SELECT $1,$2,1,id FROM places WHERE source_id=$3', [owner, randomUUID(), '8456993']);
  await db.query("UPDATE places SET name='Tesa Junction',staff_locked=true WHERE source_id='2294668'");
  const waiting = randomUUID(); const elsewhere = randomUUID();
  await db.query("INSERT INTO place_import_runs(id,status,countries) VALUES($1,'ready','{GH}'),($2,'ready','{NG}')", [waiting, elsewhere]);
  await db.query(`INSERT INTO place_import_changes(run_id,position,action,place_id,data) VALUES($1,0,'add',$3,'{"name":"Mepeasm","country":"GH"}'),($2,0,'add',$4,'{"name":"Dome","country":"NG"}')`, [waiting, elsewhere, randomUUID(), randomUUID()]);
  await other.exec(migration);
  assert.deepEqual((await db.query('SELECT id,status FROM place_import_runs ORDER BY status')).rows, [{ id: waiting, status: 'discarded' }, { id: elsewhere, status: 'ready' }]);
  assert.deepEqual((await db.query("SELECT status,parent_name FROM places WHERE source_id='8456993'")).rows, [{ status: 'approved', parent_name: 'Accra' }]);
  assert.deepEqual((await db.query("SELECT name FROM places WHERE name LIKE 'Tesa%' AND name NOT LIKE 'Tesan%'")).rows, [{ name: 'Tesa Junction' }]);
  await other.close();
});

test('Matlao’s own Dome, which an earlier import put at the Dome near Amasaman, gets its right position back', async () => {
  const other = await database((n) => n < FILE); const db = wrap(other);
  await importLike(db);
  await db.query("UPDATE places SET latitude=5.72106,longitude=-0.36623 WHERE source_id='GH/area/accra/dome'");
  await db.query("INSERT INTO place_sources(source,source_id,place_id) SELECT x.a,x.b,id FROM places,(VALUES('geonames','2301638'),('cetech-open-places','GH-AA-00507')) AS x(a,b) WHERE places.source_id='GH/area/accra/dome'");
  await other.exec(migration); await other.exec(migration);
  const dome = "SELECT id,latitude,longitude FROM places WHERE source_id='GH/area/accra/dome'";
  const place = (await db.query(dome)).rows[0] as any;
  assert.deepEqual([place.latitude, place.longitude], [5.655423, -0.232884]);
  assert.deepEqual((await db.query('SELECT source_id FROM place_sources WHERE place_id=$1 ORDER BY 1', [place.id])).rows, [{ source_id: '2301639' }, { source_id: 'GH/area/accra/dome' }]);
  assert.equal((await db.query("SELECT 1 FROM place_moves WHERE item='import record let go'")).rows.length, 2);
  const west = { ...candidates().find((c) => c.name === 'Dome')!, sourceId: '2301638', latitude: 5.72106, longitude: -0.36623 };
  const changes = await diffCandidates(db as any, settings, [west, ...candidates()] as any);
  assert.deepEqual(changes.filter((c: any) => c.action === 'add').map((c: any) => [c.data.name, c.data.latitude]), [['Dome', 5.72106]], 'the next import gives the other Dome its own place');
  assert.ok(changes.every((c: any) => c.action !== 'update' || Object.keys(c.data).join() === 'mappings'));
  await other.close();
});

test('an import shows places near Madina as part of Accra', () => {
  const place = (name: string, latitude: number, longitude: number, population: number | null, region = 'Greater Accra') => ({ name, latitude, longitude, population, region, country: 'GH', parent: null }) as any;
  const list = [place('Accra', 5.556, -0.197, 2_000_000), place('Medina Estates', 5.686, -0.168, 100_000), place('Newplace', 5.69, -0.16, null), place('Tema', 5.67, -0.017, 160_000), place('Harbour', 5.66, -0.01, null)];
  assignParents(list);
  assert.deepEqual(list.map((p) => p.parent), ['Greater Accra', 'Accra', 'Accra', 'Accra', 'Tema']);
});
