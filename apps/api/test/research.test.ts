import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ResearchService, parseKeywordRow, parseRankingEntries } from '../dist/admin/research.service.js';

// Keyword research and rankings (M-034). Every keyword and entry here is synthetic,
// inside an isolated test database; production has no fixtures or seeded rankings.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const research = new ResearchService(database as any);
const actor = (displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName });
const moderator = actor('Research test moderator');
const administrator = actor('Research test administrator');
const member = actor('Research test member');
const placeId = randomUUID();

before(async () => {
  const names = (await readdir(new URL('../migrations/', import.meta.url))).filter((name) => /^\d+.*\.sql$/.test(name) && !/^000[67]_/.test(name)).sort();
  for (const name of names) await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  for (const account of [moderator, administrator, member]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [account.identityId, 'https://research.example.test', account.identityId, account.accountId, account.displayName]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator'),($2,'admin')", [moderator.identityId, administrator.identityId]);
  await sql.query(`INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source) VALUES($1,'Research test area','Research test city','GH','neighbourhood',true,'approved','test-fixture')`, [placeId]);
});
after(async () => { await pg.close(); });

const importBody = (extra: Record<string, unknown> = {}) => ({
  source: 'dataforseo', sourceDetail: 'Keywords Data API export, Google Ads, Ghana, English', countryCode: 'gh', language: 'en', observedOn: '2026-12-01',
  rows: [{ keyword: 'Knotless braids Accra', monthlySearchVolume: 1300, competition: 0.42, cpcUsd: 0.18 }, { keyword: 'Cornrows near me' }], ...extra,
});

test('keyword rows keep only the metrics their source measures', () => {
  assert.throws(() => parseKeywordRow({ keyword: 'braids', monthlySearchVolume: 10 }, 'search_trends'), /interest from 0 to 100 only/);
  assert.throws(() => parseKeywordRow({ keyword: 'braids', trendIndex: 50 }, 'dataforseo'), /not a trend index/);
  assert.throws(() => parseKeywordRow({ keyword: 'braids', trendIndex: 101 }, 'search_trends'), /from 0 to 100/);
  const row = parseKeywordRow({ keyword: '  Twist   Out ', monthlySearchVolume: '1,200' }, 'dataforseo');
  assert.equal(row.keyword, 'Twist Out');
  assert.equal(row.key, 'twist out');
  assert.equal(row.volume, 1200);
  assert.equal(row.competition, null, 'an unreported metric stays empty');
});

test('staff import keyword rows with their source, country, language and date', async () => {
  await assert.rejects(research.importKeywords(member, importBody()), /review role is required/);
  await assert.rejects(research.importKeywords(moderator, importBody({ observedOn: '2999-01-01' })), /future/);
  await assert.rejects(research.importKeywords(moderator, importBody({ sourceDetail: '' })), /Describe where the rows came from/);
  const result = await research.importKeywords(moderator, importBody({ rows: [...importBody().rows, { keyword: 'knotless braids accra' }, { keyword: 'Fade', trendIndex: 20 }] }));
  assert.equal(result.imported, 2);
  assert.deepEqual(result.skipped.map((row: any) => row.row), [3, 4]);
  const listed = await research.keywords(moderator, { country: 'GH' });
  assert.equal(listed.items.length, 2);
  const knotless = listed.items.find((item: any) => item.keyword === 'Knotless braids Accra');
  assert.deepEqual([knotless.monthlySearchVolume, knotless.competition, knotless.cpcUsd, knotless.trendIndex, knotless.language, knotless.observedOn], [1300, 0.42, 0.18, null, 'en', '2026-12-01']);
  const cornrows = listed.items.find((item: any) => item.keyword === 'Cornrows near me');
  assert.equal(cornrows.monthlySearchVolume, null, 'no volume is invented');
  assert.equal(listed.batches[0].rows, 2);
  assert.equal((await research.keywords(moderator, { q: 'cornrow' })).items.length, 1);
  assert.equal((await research.keywords(moderator, { source: 'search_trends' })).items.length, 0);
  await assert.rejects(research.keywords(moderator, { cursor: 'not-a-cursor' }), /no longer valid/);
  const removed = await research.deleteBatch(moderator, result.batchId);
  assert.equal(removed.removed, 2);
  assert.equal((await research.keywords(moderator, {})).items.length, 0);
  const audit = await sql.query("SELECT action FROM audit_events WHERE resource_id=$1 ORDER BY created_at", [result.batchId]);
  assert.deepEqual(audit.rows.map((row: any) => row.action), ['research.keywords_imported', 'research.keywords_removed']);
});

test('AI writer keywords come from published posts, by country, without metrics', async () => {
  const collectionId = randomUUID();
  const narration = randomUUID();
  await sql.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Research test')", [collectionId, member.accountId]);
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at)
    VALUES($1,$2,'audio','ready','n.m4a','o/n','u/n','audio/mp4',100,now()+interval '1 hour')`, [narration, member.accountId]);
  for (const [status, keywords] of [['published', ['Knotless braids', 'Accra salon']], ['published', ['knotless braids']], ['needs_review', ['Hidden draft keyword']]] as const) {
    await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,narration_asset_id,status,article_keywords,published_at)
      VALUES($1,$2,$3,'f',$4,$5,$6,$7,$8,CASE WHEN $7='published' THEN now() END)`, [randomUUID(), member.accountId, randomUUID(), collectionId, placeId, narration, status, keywords]);
  }
  await assert.rejects(research.writerKeywords(member, {}), /review role is required/);
  const result = await research.writerKeywords(moderator, { country: 'gh' });
  assert.equal(result.source, 'ai_writer');
  assert.deepEqual(result.items.map((item: any) => [item.keyword.toLowerCase(), item.posts]), [['knotless braids', 2], ['accra salon', 1]]);
  assert.ok(result.items.every((item: any) => !('monthlySearchVolume' in item)));
});

test('rankings publish only with sources, a method and evidence for every entry', async () => {
  assert.throws(() => parseRankingEntries([{ styleName: 'Box braids', evidence: '' }]), /needs evidence/);
  assert.throws(() => parseRankingEntries([{ styleName: 'Box braids', evidence: 'Survey A' }, { styleName: 'box braids', evidence: 'Survey A' }]), /listed twice/);
  await assert.rejects(research.createRanking(moderator, { audience: 'female', countryCode: 'GH', year: 2019 }), /from 2020/);
  const { list } = await research.createRanking(moderator, { audience: 'female', countryCode: 'gh', year: 2024 });
  assert.equal(list.status, 'draft');
  await assert.rejects(research.createRanking(moderator, { audience: 'female', countryCode: 'GH', year: 2024 }), /already exists/);
  await assert.rejects(research.publishRanking(moderator, list.id, { version: list.version }), /admin role is required/);
  await assert.rejects(research.publishRanking(administrator, list.id, { version: list.version }), /name at least one source, explain the method in at least 20 characters, add at least one entry/);
  const saved = (await research.updateRanking(moderator, list.id, {
    version: list.version, methodology: 'Order follows the survey share for each style, highest first.',
    sources: [{ name: 'Example salon survey', url: 'https://example.test/survey', retrievedOn: '2026-12-01' }],
    entries: [{ styleName: 'Knotless braids', evidence: 'Example salon survey, 31% of answers' }, { styleName: 'Cornrows', evidence: 'Example salon survey, 22% of answers' }],
  })).list;
  assert.deepEqual(saved.entries.map((entry: any) => [entry.position, entry.styleName]), [[1, 'Knotless braids'], [2, 'Cornrows']]);
  await assert.rejects(research.updateRanking(moderator, list.id, { version: list.version, sources: [], entries: [] }), /Someone else changed/);
  assert.deepEqual((await research.publicRankings({})).items, [], 'a draft is not public');
  const published = (await research.publishRanking(administrator, list.id, { version: saved.version })).list;
  assert.equal(published.status, 'published');
  await assert.rejects(research.updateRanking(moderator, list.id, { version: published.version, sources: [], entries: [] }), /Withdraw this ranking/);
  const open = await research.publicRankings({ country: 'GH', year: '2024', audience: 'female' });
  assert.equal(open.items.length, 1);
  const shown = (await research.publicRanking(list.id)).list;
  assert.equal(shown.entries[0].evidence, 'Example salon survey, 31% of answers');
  assert.equal(shown.entries[0].postCount, 0, 'no post names the style, so no borrowed picture (M-096)');
  assert.ok(!('image' in shown.entries[0]));
  assert.equal(open.items[0].topic, 'hairstyles');
  assert.deepEqual(open.items[0].leaders, ['Knotless braids', 'Cornrows']);
  assert.equal((await research.publicRankings({ audience: 'everyone' })).items.length, 0);
  // M-111: the lists can bring one list's detail, so the page needs one request, not two in a row.
  const withFirst: any = await research.publicRankings({ country: 'GH', open: 'first' });
  assert.deepEqual(withFirst.opened, shown, 'the opened list is exactly what GET /rankings/:id answers');
  assert.equal(((await research.publicRankings({ country: 'GH', open: list.id })) as any).opened.id, list.id);
  assert.equal(((await research.publicRankings({ country: 'GH', open: randomUUID() })) as any).opened, null, 'only a returned list opens');
  assert.equal(((await research.publicRankings({ country: 'NG', open: list.id })) as any).opened, null, 'never a list from another country');
  assert.ok(!('opened' in (await research.publicRankings({ country: 'GH' }))), 'without open the answer is unchanged');
  const countries = await research.publicRankingCountries('GH');
  assert.deepEqual(countries.countries.map((item: any) => [item.countryCode, item.lists, item.years, item.latest.id, item.latest.leaders]),
    [['GH', 1, [2024], list.id, ['Knotless braids', 'Cornrows']]], 'one row per country with its latest list (many-country picker)');
  assert.equal(countries.suggested, 'GH');
  assert.equal((await research.publicRankingCountries('NG')).suggested, null, 'a country with no ranking is never suggested');
  assert.equal(shown.sources[0].name, 'Example salon survey');
  assert.ok(!('createdBy' in shown) && !('created_by' in shown));
  const withdrawn = (await research.withdrawRanking(administrator, list.id, { version: published.version, reason: 'Survey sample was too small.' })).list;
  assert.equal(withdrawn.status, 'withdrawn');
  await assert.rejects(research.publicRanking(list.id), /not found/);
});
