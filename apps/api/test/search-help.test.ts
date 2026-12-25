import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContentService } from '../dist/content/content.service.js';
import { TestDataService } from '../dist/admin/test-data/test-data.service.js';
import { HAIR_WORDS, closestWord, joinWords, otherSearches, readSearch } from '../dist/content/search-help.js';
// @ts-ignore a plain script without types, shared with the check on staging
import { problem, searches } from '../../../scripts/quality/search-check.mjs';

test('a price and a home visit are read out of the words, and nothing else is (M-173)', () => {
  const read = (q: string) => { const { q: rest, maxPriceMinor, homeVisits } = readSearch(q); return [rest, maxPriceMinor, homeVisits]; };
  assert.deepEqual(read('braids under 200 cedis'), ['braids', 20000, false]);
  assert.deepEqual(read('knotless GHS 1,500 osu'), ['knotless osu', 150000, false]);
  assert.deepEqual(read('200cedis cornrows'), ['cornrows', 20000, false]);
  assert.deepEqual(read('haircut below 100'), ['haircut', 10000, false]);
  assert.deepEqual(read('home service barber'), ['barber', null, true]);
  assert.deepEqual(read('braider who comes to my house'), ['braider who', null, true]);
  assert.deepEqual(read('home service braids up to GH₵300'), ['braids', 30000, true]);
  assert.deepEqual(read('braids no more than 300 cedis'), ['braids', 30000, false]);
  assert.deepEqual(read('braids under 2,000,000 cedis'), ['braids', 100000000, false], 'the most a search can ask for');
  assert.deepEqual(read('cornrows under 200 cedis and updo'), ['cornrows and updo', 20000, false]);
  // The least, not the most.
  assert.deepEqual(read('dress under 200 cedis plus size'), ['dress plus size', 20000, false]);
  for (const q of ['braids over 500 cedis', 'braids more than 500 cedis', 'wigs from GHS 600', 'locs at least 1000 cedis', 'braids not less than 500 cedis', 'braids 500 cedis and above', 'wigs 500 cedis or more', 'braids over GHS 500 cedis', 'braids GHS 500 cedis and above', 'braids 500 cedis minimum', 'locs greater than 500 cedis', 'braids 500 cedis plus']) assert.deepEqual(read(q), [q, null, false], q);
  // Ages, sizes, distances and care done at home are words.
  for (const q of ['braids under 18', 'barber under 5 km', 'braids under 30 minutes', 'relaxer at home', '24 inch wig', '4c hair']) assert.deepEqual(read(q), [q, null, false], q);
});

test('a misspelt word finds the closest known one; a right or a short word is left alone (M-173)', () => {
  const lists = [HAIR_WORDS, ['osu', 'madina', 'kumasi']];
  for (const [typed, word] of [['hairdreser', 'hairdresser'], ['barbar', 'barber'], ['conrows', 'cornrows'], ['notless', 'knotless'], ['madinah', 'madina'], ['kumsai', 'kumasi'], ['dreds', 'dreads']]) assert.equal(closestWord(typed!, lists), word, typed);
  for (const typed of ['braids', 'osu', 'oso', 'zoxville', 'tema']) assert.equal(closestWord(typed, lists), null, typed);
  assert.equal(joinWords('Corn rows with beads'), 'cornrows with beads');
  assert.equal(joinWords('braids osu'), null);
});

test('the look or the trade is never left out of a search (M-173)', () => {
  const tries = (q: string, unmatched: string[], said = {}) => otherSearches(q, new Set(unmatched), [HAIR_WORDS], said);
  assert.deepEqual(tries('barber zoxville', ['barber']), []);
  assert.deepEqual(tries('braids zoxville', ['zoxville']), [{ q: 'braids', drop: [], note: { leftOut: ['zoxville'] } }]);
  assert.deepEqual(tries('braids', [], { price: 'under 200', home: 'home service' }), [
    { q: 'braids', drop: ['price'], note: { leftOut: ['under 200'] } }, { q: 'braids', drop: ['home'], note: { leftOut: ['home service'] } },
    { q: 'braids', drop: ['price', 'home'], note: { leftOut: ['under 200', 'home service'] } }]);
  assert.deepEqual(tries('ghana braids', []).map((one: any) => one.q), ['braids'], 'never the country alone (M-171)');
  assert.deepEqual(otherSearches('braids ghana', new Set(), [HAIR_WORDS], {}, new Set(['ghana'])), [], 'the country meant is kept');
  assert.deepEqual(otherSearches('silk press osu', new Set(), [HAIR_WORDS], {}, new Set(['osu'])), [], 'a look of two words stays whole');
  // Each word matches something, but nothing matches them all: fewer words, the place kept.
  const fewer = otherSearches('cornrow styles for kids in osu tonight', new Set(), [HAIR_WORDS], {}, new Set(['osu'])) as any[];
  assert.deepEqual(fewer.map((one) => [one.q, one.note.leftOut]), [
    ['cornrow kids osu', ['tonight']], ['cornrow osu', ['tonight', 'kids']], ['kids osu', ['tonight', 'cornrow']]]);
});

const pg = new PGlite();
const client = (connection: any) => ({ query: async (statement: string, params: unknown[] = []) => {
  const result = await connection.query(statement, params);
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
} });
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))), pool: { end: async () => {} } };
const content = new ContentService(database as any);
const search = (query: Record<string, unknown>) => content.searchPublic(query) as Promise<any>;

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  const admin = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: 'Staging admin' };
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [admin.accountId, admin.displayName]);
  await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://accesslobby.test',$4,$2,$3)", [admin.identityId, admin.accountId, admin.displayName, admin.identityId]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [admin.identityId, admin.accountId]);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
  // The same samples as on staging, so this list and the check there measure the same thing.
  const samples = new TestDataService(database as any);
  samples.env = { APP_ORIGIN: 'https://staging.matlao.com' };
  samples.waitMs = 200; samples.pollMs = 20;
  samples.source = async (titles: string[]) => new Map(titles.map((t) => [t, async () => ({ bytes: new Uint8Array([1, 2, 3, 4]), contentType: 'image/jpeg', credit: 'Someone', licence: 'CC BY-SA 4.0' })]));
  samples.store = { put: async () => {}, remove: async () => {} };
  await samples.load(admin);
  // Stand in for the worker: media become ready and posts go live.
  const worker = setInterval(() => {
    void sql.query("UPDATE media_assets SET status='ready' WHERE status='uploaded'");
    void sql.query("UPDATE posts SET status='published',published_at=requested_published_at WHERE status='processing' AND id IN (SELECT (payload->>'postId')::uuid FROM jobs WHERE kind='publish-post')");
  }, 10);
  await samples.settled();
  clearInterval(worker);
  assert.equal((await samples.status(admin)).progress.phase, 'done');
});
after(async () => { await pg.close(); });

test('at least 45 of the fifty searches give a useful result (roadmap P1-3)', async () => {
  assert.equal(searches.length, 50);
  const failed: string[] = [];
  for (const one of searches) {
    const why = problem(one, await search({ q: one.q }));
    if (why) failed.push(`${one.q}: ${why}`);
  }
  console.log(`${50 - failed.length} of 50 useful\n${failed.join('\n')}`);
  assert.ok(failed.length <= 5, failed.join('\n'));
});

test('price and home visits filter services, and posts through their own service (M-173)', async () => {
  const cheap = await search({ q: 'braids', maxPrice: '200' });
  assert.deepEqual(cheap.services.map((item: any) => item.name), ['Cornrows with beads']);
  assert.ok(cheap.posts.length > 0 && cheap.posts.every((post: any) => /Cornrows straight back/.test(post.caption)));
  assert.deepEqual(cheap.filters, { maxPrice: 200, homeVisits: false });
  const home = await search({ home: '1' });
  assert.deepEqual(home.services.map((item: any) => item.name).sort(), ['Knotless braids, mid-back', 'Low cut and beard trim']);
  assert.ok(home.services.every((item: any) => item.homeVisits === true));
  assert.deepEqual((await search({ home: '1', maxPrice: '100' })).services.map((item: any) => item.name), ['Low cut and beard trim']);
  assert.deepEqual((await search({ area: 'Osu' })).services.length > 0, true, 'a place alone shows its services');
  // A price nobody meets: the look is still shown, and the answer says that the price was left out.
  const none = await search({ q: 'knotless braids under 100 cedis' });
  assert.ok(none.services.length > 0);
  assert.deepEqual(none.note, { leftOut: ['under 100 cedis'] });
  // Only the price is in the way, so the home visit stays.
  const visit = await search({ q: 'home service knotless braids under 100 cedis' });
  assert.deepEqual([visit.note, visit.filters], [{ leftOut: ['under 100 cedis'] }, { maxPrice: null, homeVisits: true }]);
  // A price above the limit, and words nothing matches: an empty page or a note, never an error.
  assert.ok((await search({ q: 'braids zzkq under 2,000,000 cedis' })).posts.length > 0);
  // "over" is left out on the second try; what remains is not read as the most.
  await sql.query("UPDATE content_offerings SET description=description || ' From 500 cedis.' WHERE kind='service'");
  const least = await search({ q: 'braids over 500 cedis' });
  assert.equal(least.filters.maxPrice, null);
  assert.ok(least.services.length > 0);
  // A filter that was chosen is never left out.
  assert.deepEqual((await search({ q: 'knotless braids', maxPrice: '100' })).services, []);
  await assert.rejects(search({ maxPrice: 'cheap' }), /price/i);
});

test('a search that finds nothing stays within a bounded number of reads (M-173)', async () => {
  let reads = 0;
  const counting = new ContentService({ ...database, query: (...args: [string, unknown[]?]) => { reads++; return sql.query(...args); } } as any);
  for (const q of ['corn rows locs wigs asktown tonigt home service under 90 cedis', 'hairdreser wigs locs cornrows kids osu tema home visit under 5 cedis']) {
    reads = 0;
    await counting.searchPublic({ q });
    console.log(`${reads} reads`);
    assert.ok(reads <= 100, `${reads} reads`);
  }
});
