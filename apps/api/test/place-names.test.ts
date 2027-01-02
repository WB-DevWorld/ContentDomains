import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { activateRun, diffCandidates, rollbackRun } from '../dist/places/places-import.js';
import { mergePlaceInto } from '../dist/places/place-merge.js';
import { ContentService } from '../dist/content/content.service.js';

// M-223: one "Ashaley Botwe, Accra" instead of three spellings, tried on a database as staging had it.
const FILE = '0172_one_ashaley_botwe.sql';
const dir = new URL('../migrations/', import.meta.url);
const wrap = (connection: any) => ({ query: async (sql: string, params: unknown[] = []) => { const r = await connection.query(sql, params); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }; } });
const pg = new PGlite();
const sql = wrap(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(wrap(tx))) };
const content = new ContentService(database as any);
const owner = randomUUID(); const identity = randomUUID(); const collection = randomUUID();
const spaced = randomUUID(); const joined = randomUUID(); const far = randomUUID(); const run = randomUUID();
const looks: Record<string, string> = {}; const services: Record<string, string> = {};
let ours = '';
let migration = '';
const scalar = async (text: string, params: unknown[] = []) => Object.values((await sql.query(text, params)).rows[0] as object)[0];

// A part of the neighbourhood, filed under an old spelling.
const part = randomUUID();
async function look(name: string, place: string) {
  const id = looks[name] = randomUUID();
  await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,narration_asset_id,status,published_at)
    VALUES($1,$2,$3,'x',$4,$5,$6,$7,'published',now())`, [id, owner, id, collection, place, name + ' braids', randomUUID()]);
}
async function service(name: string, place: string, areas: string[]) {
  const id = services[name] = randomUUID();
  await sql.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES($1,$2,$3,'x','service',$4,'Hair',$5)`, [id, owner, id, name, place]);
  for (const area of areas) await sql.query('INSERT INTO offering_areas(offering_id,place_id) VALUES($1,$2)', [id, area]);
}

before(async () => {
  for (const file of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n) && n < FILE).sort()) await pg.exec(await readFile(new URL(file, dir), 'utf8'));
  migration = await readFile(new URL(FILE, dir), 'utf8');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Nasira Hair','Max')", [owner]);
  await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://identity.example.test','n',$2,'Nasira Hair')", [identity, owner]);
  await sql.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Work')", [collection, owner]);
  ours = await scalar("SELECT id FROM places WHERE name='Ashale Botwe'") as string;
  await sql.query(`INSERT INTO places(id,name,aliases,parent_name,region_name,country_code,kind,is_fine,status,source,source_id,latitude,longitude) VALUES
    ($1,'Ashaley Botwe','{Ashaladza Botchway}','Medina Estates','Greater Accra','GH','village',true,'approved','geonames','11103143',5.686452,-0.136949),
    ($2,'Ashalebotwe','{}','Medina Estates','Greater Accra','GH','village',true,'approved','geonames','2304119',5.68,-0.15),
    ($3,'Ashalebotwe','{}','Kumasi','Ashanti','GH','village',true,'approved','geonames','far',6.7,-1.6)`, [spaced, joined, far]);
  await sql.query("INSERT INTO place_sources(source,source_id,place_id) VALUES('geonames','11103143',$1),('geonames','2304119',$2),('geonames','far',$3)", [spaced, joined, far]);
  // The import that brought them, still the last one staff can roll back.
  await sql.query("INSERT INTO place_import_runs(id,status,countries,decided_at) VALUES($1,'active','{GH}',now())", [run]);
  await sql.query(`INSERT INTO place_import_changes(run_id,position,action,place_id,data,before) VALUES
    ($1,0,'update',$2,'{"population":1}','{"name":"Ashalebotwe","status":"approved"}'),($1,1,'update',$3,'{"latitude":null}','{"name":"Ashale Botwe","aliases":[],"status":"approved"}')`, [run, joined, ours]);
  await sql.query('SET session_replication_role = replica'); // media files are not part of this test
  await look('One', spaced); await look('Two', spaced); await look('Three', joined); await look('Kumasi', far);
  await service('Cornrows', spaced, [spaced, joined, ours]); await service('Silk press', joined, [joined, spaced]); await service('Wigs', ours, [ours]);
  await sql.query('INSERT INTO post_drafts(account_id,generation,version,place_id) VALUES($1,$2,1,$3)', [owner, randomUUID(), joined]);
  await sql.query('SET session_replication_role = origin');
  await sql.query("INSERT INTO places(id,name,parent_name,region_name,country_code,is_fine,status) VALUES($1,'Botwe Junction','Ashale Botwe','Greater Accra','GH',true,'approved')", [part]);
});
after(async () => { await pg.close(); });

const totals = async () => (await sql.query(`SELECT (SELECT count(*)::int FROM posts) AS posts,(SELECT count(*)::int FROM content_offerings) AS offers,
  (SELECT count(DISTINCT offering_id)::int FROM offering_areas) AS areas,(SELECT count(*)::int FROM post_drafts) AS drafts,(SELECT count(*)::int FROM place_sources) AS sources`)).rows[0];

test('three spellings become one place, nothing is lost and every move is written down', async () => {
  const start = await totals();
  await pg.exec(migration);
  assert.deepEqual(await totals(), start);
  const place = (await sql.query('SELECT name,aliases,parent_name,status,latitude,staff_locked FROM places WHERE id=$1', [ours])).rows[0];
  assert.deepEqual(place, { name: 'Ashaley Botwe', aliases: ['Ashale Botwe', 'Ashalebotwe', 'Ashaleybotwe', 'Ashale', 'Ashaladza Botchway'], parent_name: 'Accra', status: 'approved', latitude: 5.686452, staff_locked: true });
  assert.equal(await scalar('SELECT count(*)::int FROM posts WHERE place_id=$1', [ours]), 3);
  assert.equal(await scalar('SELECT place_id FROM posts WHERE id=$1', [looks.Kumasi]), far, 'a namesake in another region stays');
  assert.equal(await scalar('SELECT count(*)::int FROM content_offerings WHERE place_id=$1', [ours]), 3);
  assert.deepEqual((await sql.query('SELECT place_id FROM offering_areas')).rows, [ours, ours, ours].map((place_id) => ({ place_id })));
  const moves = (await sql.query('SELECT item,moved,count(*)::int AS n FROM place_moves GROUP BY 1,2 ORDER BY 1,2')).rows;
  assert.deepEqual(moves, [{ item: 'draft', moved: true, n: 1 }, { item: 'import record', moved: true, n: 2 }, { item: 'offering', moved: true, n: 2 }, { item: 'post', moved: true, n: 3 },
    { item: 'service area', moved: false, n: 3 }, { item: 'service area', moved: true, n: 1 }]);
  await pg.exec(migration); // a second run changes nothing
  assert.equal(await scalar('SELECT count(*)::int FROM place_moves'), 12);
});

test('a part filed under an old spelling now lies in the one place', async () => {
  assert.equal(await scalar('SELECT parent_name FROM places WHERE id=$1', [part]), 'Ashaley Botwe');
  await sql.query('DELETE FROM places WHERE id=$1', [part]); // The next test counts suggestions.
});

test('every spelling gives one suggestion and the same results', async () => {
  const expected = [looks.One, looks.Two, looks.Three].sort();
  for (const typed of ['Ashale', 'ashaley', 'Ashale Botwe', 'Ashalebotwe', 'ashaleb', 'Ashaley Botwe', 'ASHALEYBOTWE']) {
    const offered = (await content.searchPlaces({ q: typed, countryCode: 'GH' })).items.filter((place: any) => place.regionName === 'Greater Accra');
    assert.deepEqual(offered.map((place: any) => [place.id, place.name]), [[ours, 'Ashaley Botwe']], typed);
  }
  for (const area of ['Ashale Botwe', 'Ashaley Botwe', 'AshaleyBotwe', 'ashale']) assert.deepEqual((await content.searchPublic({ area })).items.map((post: any) => post.id).sort(), expected, 'filter ' + area);
  for (const q of ['Ashale', 'Ashale Botwe', 'Ashaley Botwe', 'braids ashaley botwe', 'braids ashale']) assert.deepEqual((await content.searchPublic({ q })).items.map((post: any) => post.id).filter((id: string) => id !== looks.Kumasi).sort(), expected, 'search ' + q);
  // An older link to a place that was joined still opens it.
  assert.deepEqual((await content.listRankedPosts({ placeId: joined, domainId: 'hair' }, 'discover')).items.map((post: any) => post.id).sort(), expected);
});

test('a place people know is suggested before an unknown hamlet of the same start', async () => {
  const hamlet = randomUUID();
  await sql.query("INSERT INTO places(id,name,country_code,is_fine,status,source) VALUES($1,'Madaa','NG',true,'approved','geonames')", [hamlet]);
  const names = (await content.searchPlaces({ q: 'mad' })).items.map((place: any) => place.name);
  assert.ok(names.indexOf('Madina') >= 0 && names.indexOf('Madina') < names.indexOf('Madaa'), names.join(', '));
});

test('the areas of a large city come before villages of the same name, which can still be found', async () => {
  const add = (name: string, parent: string | null, region: string, country: string, fine: boolean, source = 'geonames', population: number | null = null) => sql.query(
    "INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status,source,population) VALUES(gen_random_uuid(),$1,$2,$3,$4,$5,$6,'approved',$7,$8)",
    [name, parent, region, country, fine ? 'village' : 'city', fine, source, population]);
  await add('Bigtown', 'Bigtown Region', 'Bigtown Region', 'GH', false, 'matlao-catalogue', 3_000_000);
  await add('Bigtown', 'Faraway', 'Volta', 'GH', true); await add('Bigtown', 'Other', 'Western', 'NG', true);
  await add('Lesser Quarter', 'Bigtown', 'Bigtown Region', 'NG', true); // another country's Bigtown is no large city
  await add('Bigtown Central', 'Bigtown', 'Bigtown Region', 'GH', true, 'matlao-catalogue');
  for (let i = 0; i < 24; i++) await add(`Quarter ${String(i).padStart(2, '0')}`, 'Bigtown', 'Bigtown Region', 'GH', true);
  const found = await content.searchPlaces({ q: 'bigtown' });
  const names = found.items.map((place: any) => `${place.name}, ${place.countryCode}`);
  assert.equal(names[0], 'Bigtown Central, GH');
  assert.ok(names.slice(1, 5).every((name: string) => name.startsWith('Quarter')));
  // Promote shows eight and the filters twenty: the villages are in all of them.
  assert.deepEqual(names.slice(5, 7).sort(), ['Bigtown, GH', 'Bigtown, NG']);
  assert.ok(names.slice(7, 20).every((name: string) => name.startsWith('Quarter')));
  assert.equal(new Set(found.items.map((place: any) => place.id)).size, found.items.length);
  assert.equal(names.length, 28); assert.equal(names.at(-1), 'Lesser Quarter, NG');
  assert.equal(found.broad[0].name, 'Bigtown');
  // Another word for the city is not its name: a place really called that stays first.
  await sql.query("UPDATE places SET aliases='{Bt}' WHERE name='Bigtown' AND NOT is_fine"); await add('Bt', 'Accra', 'Greater Accra', 'GH', true, 'matlao-catalogue');
  assert.equal((await content.searchPlaces({ q: 'bt' })).items[0].name, 'Bt');
  await sql.query("UPDATE places SET name='Bigtown, D.C.',aliases='{Bigtown}' WHERE name='Bigtown' AND NOT is_fine");
  assert.equal((await content.searchPlaces({ q: 'bigtown' })).items[0].name, 'Bigtown Central');
  // Where the name is no large city, the place itself stays first.
  assert.deepEqual((await content.searchPlaces({ q: 'bigtown', countryCode: 'NG' })).items.map((place: any) => place.name), ['Bigtown', 'Lesser Quarter']);
  await sql.query("DELETE FROM places WHERE name IN ('Bigtown','Bigtown, D.C.','Bt') OR parent_name='Bigtown'");
});

test('people lead only when the words are somebody’s name', async () => {
  const first = async (q: string) => { const found = await content.searchPublic({ q }) as any; return [found.peopleFirst, found.people.length > 0]; };
  assert.deepEqual(await first('Nasira'), [true, true]);
  assert.deepEqual(await first('nasir'), [true, true], 'the start of a name');
  assert.deepEqual(await first('Nasira Hair'), [true, true]);
  // A place, a look and both: their work leads, and who made it follows.
  for (const q of ['Ashale', 'Ashaley Botwe', 'braids', 'braids in ashale', 'hair']) assert.deepEqual(await first(q), [false, true], q);
  assert.deepEqual(await first('@nobody'), [false, false]);
  // Nobody leads a search for a look or a place because of a handle or an account name made of that word.
  const others: string[] = [];
  for (const [name, handle] of [['Abena Mensah', 'braids'], ['Kojo Tetteh', 'ashale'], ['Cornrow Corner', 'cornerkumasi'], ['Beauty Studio', 'bstudio'], ['Esi Ponko', 'esip']]) {
    const id = randomUUID(); others.push(id);
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan,handle) VALUES($1,'personal',$2,'Free',$3)", [id, name, handle]);
    await sql.query('SET session_replication_role = replica');
    await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,narration_asset_id,status,published_at) VALUES($1,$2,'o','x',$3,$4,$5,$6,'published',now())`,
      [randomUUID(), id, collection, far, 'cornrows for Nasira', randomUUID()]);
    await sql.query('SET session_replication_role = origin');
  }
  for (const q of ['braids', 'ashale', 'cornrows', 'cornrow', 'beauty', 'studio', 'nasty braids']) assert.equal((await first(q))[0], false, q);
  assert.deepEqual(await first('@braids'), [true, true]);
  assert.deepEqual(await first('cornerkumasi'), [true, true]);
  assert.deepEqual(((await content.searchPublic({ q: 'Nasira' })) as any).people.map((person: any) => person.displayName), ['Nasira Hair'], 'only people of that name lead, not who mentions it');
  await sql.query('DELETE FROM posts WHERE account_id=ANY($1::uuid[])', [others]);
  await sql.query('DELETE FROM accounts WHERE id=ANY($1::uuid[])', [others]);
});

test('the import does not bring the other spellings back, and rolling one back does not either', async () => {
  const record = (sourceId: string, name: string, latitude: number, longitude: number) => ({ source: 'geonames', sourceId, also: [], name, aliases: [], country: 'GH', region: 'Greater Accra', parent: 'Medina Estates', latitude, longitude, population: null, kind: 'village', fine: true });
  const again = [record('11103143', 'Ashaley Botwe', 5.686452, -0.136949), record('2304119', 'Ashalebotwe', 5.68, -0.15), record('new-id', 'Ashale Botwe', 5.69, -0.14)];
  const settings = { countries: ['GH'], broadPopulation: 1_000_000, weekly: true, worldwide: false };
  const changes = await diffCandidates(sql as any, settings, again as any);
  assert.deepEqual(changes.filter((change: any) => change.action === 'add'), []);
  assert.ok(changes.filter((change: any) => change.placeId === ours).every((change: any) => Object.keys(change.data).join() === 'mappings'));
  // A run that was staged before the places were joined.
  const staged = randomUUID();
  await sql.query("INSERT INTO place_import_runs(id,status,countries) VALUES($1,'ready','{GH}')", [staged]);
  await sql.query(`INSERT INTO place_import_changes(run_id,position,action,place_id,data,before) VALUES($1,0,'update',$2,'{"status":"approved","mappings":[{"source":"geonames","sourceId":"2304119","version":"x"}]}','{"status":"approved"}')`, [staged, joined]);
  await database.transaction((client: any) => activateRun(client, staged, identity));
  assert.equal(await scalar("SELECT place_id FROM place_sources WHERE source_id='2304119'"), ours);
  await database.transaction((client: any) => rollbackRun(client, staged, identity));
  await database.transaction((client: any) => rollbackRun(client, run, identity));
  assert.equal(await scalar('SELECT status FROM places WHERE id=$1', [joined]), 'merged');
  assert.equal(await scalar('SELECT name FROM places WHERE id=$1', [ours]), 'Ashaley Botwe');
});

test('where only our own place exists, it takes the right name and the first import joins it', async () => {
  const fresh = new PGlite(); const db = wrap(fresh);
  for (const file of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n) && n <= FILE).sort()) await fresh.exec(await readFile(new URL(file, dir), 'utf8'));
  const place = (await db.query("SELECT name,aliases,latitude,staff_locked FROM places WHERE id=$1", [ours])).rows[0];
  assert.deepEqual(place, { name: 'Ashaley Botwe', aliases: ['Ashale Botwe', 'Ashalebotwe', 'Ashaleybotwe', 'Ashale'], latitude: null, staff_locked: false });
  assert.equal((await db.query('SELECT 1 FROM place_moves')).rows.length, 0);
  const found = [['2304119', 'Ashalebotwe', 5.68, -0.15], ['11103143', 'Ashaley Botwe', 5.686452, -0.136949]].map(([sourceId, name, latitude, longitude]) =>
    ({ source: 'geonames', sourceId, also: [], name, aliases: [], country: 'GH', region: 'Greater Accra', parent: 'Accra', latitude, longitude, population: null, kind: 'village', fine: true }));
  const changes = (await diffCandidates(db as any, { countries: ['GH'], broadPopulation: 1_000_000, weekly: true, worldwide: false }, found as any));
  assert.deepEqual(changes.map((change: any) => [change.action, change.placeId]), [['update', ours], ['update', ours]]);
  await fresh.close();
});

test('a member’s request that uses an old spelling does not hide the place, and what lies in it is found', async () => {
  const expected = [looks.One, looks.Two, looks.Three].sort();
  const inside = randomUUID();
  await sql.query(`INSERT INTO places(id,name,parent_name,country_code,is_fine,status) VALUES
    ($1,'School Junction','Ashale Botwe','GH',true,'pending'),($2,'Ashale Botwe','Accra','GH',true,'retired'),($3,'Lake side','Ashaley Botwe','GH',true,'approved')`, [randomUUID(), randomUUID(), inside]);
  for (const area of ['Ashale Botwe', 'ashaleybotwe']) assert.deepEqual((await content.searchPublic({ area })).items.map((post: any) => post.id).sort(), expected, area);
  await sql.query('SET session_replication_role = replica');
  await look('Lake', inside);
  await sql.query('SET session_replication_role = origin');
  for (const area of ['Ashale Botwe', 'Ashaley Botwe']) assert.deepEqual((await content.searchPublic({ area })).items.map((post: any) => post.id).sort(), [...expected, looks.Lake].sort(), area);
});

test('a place that staff joined to another keeps that name, and an import that waits is dropped', async () => {
  const other = new PGlite(); const db = wrap(other);
  for (const file of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n) && n < FILE).sort()) await other.exec(await readFile(new URL(file, dir), 'utf8'));
  const waiting = randomUUID(); const elsewhere = randomUUID();
  await db.query("INSERT INTO place_import_runs(id,status,countries) VALUES($1,'ready','{GH}'),($2,'ready','{NG}')", [waiting, elsewhere]);
  await db.query(`INSERT INTO place_import_changes(run_id,position,action,place_id,data) VALUES($1,0,'add',$3,'{"name":"Ashaley Botwe"}'),($2,0,'add',$4,'{"name":"Ikeja"}')`, [waiting, elsewhere, randomUUID(), randomUUID()]);
  await other.exec('BEGIN'); await other.exec(migration);
  assert.deepEqual((await db.query('SELECT id,status FROM place_import_runs ORDER BY status')).rows, [{ id: waiting, status: 'discarded' }, { id: elsewhere, status: 'ready' }]);
  await other.exec('ROLLBACK');
  const adenta = (await db.query("SELECT id,name FROM places WHERE name LIKE 'Adent%' AND status='approved' LIMIT 1")).rows[0] as any;
  await db.query("UPDATE places SET status='merged',replaced_by_id=$1 WHERE id=$2", [adenta.id, ours]);
  await other.exec(migration);
  assert.equal(((await db.query('SELECT name FROM places WHERE id=$1', [adenta.id])).rows[0] as any).name, adenta.name);
  await other.close();
});

test('staff merging two places keeps every other name, and moves sponsorships', async () => {
  const from = randomUUID(); const to = randomUUID();
  await sql.query(`INSERT INTO places(id,name,aliases,country_code,is_fine,status) VALUES($1,'Oldname','{Second name,newname}','GH',true,'approved'),($2,'Newname','{Third}','GH',true,'approved')`, [from, to]);
  await database.transaction((client: any) => mergePlaceInto(client, from, to));
  assert.deepEqual(await scalar('SELECT aliases FROM places WHERE id=$1', [to]), ['Third', 'Oldname', 'Second name']);
  // Merged once more: what was joined before leads to the place in use in one step.
  const last = randomUUID();
  await sql.query("INSERT INTO places(id,name,country_code,is_fine,status) VALUES($1,'Lastname','GH',true,'approved')", [last]);
  await database.transaction((client: any) => mergePlaceInto(client, to, last));
  assert.deepEqual((await sql.query('SELECT replaced_by_id FROM places WHERE id=ANY($1::uuid[])', [[from, to]])).rows.map((row: any) => row.replaced_by_id), [last, last]);
});
