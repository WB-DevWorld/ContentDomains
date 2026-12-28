import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ContentService } from '../dist/content/content.service.js';
import { PromotionService } from '../dist/promotions/promotion.service.js';
import { AdsService, spotKeyFor } from '../dist/promotions/ads.service.js';
import { measuredReach } from '../dist/promotions/ad-traffic.js';
import {
  capacityProblem, dayRate, daysBetween, dayState, issueSponsorToken, parseDays, readSponsorToken, seasonFor, secondPrices,
} from '../dist/promotions/ads-math.js';
import { DEFAULT_ADS_SETTINGS } from '../dist/promotions/ads-settings.js';

// M-132: Matlao Ads. Sponsor spots by chosen days (exclusive, co-sponsors, share of voice),
// targeting, frequency caps, floor prices by page and season, bidding per spot, native ads,
// and reach estimates from real traffic (signed-out visitors included).
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
let clock = Date.parse('2027-01-20T10:00:00Z');
const now = () => clock;
const DAY = 86_400_000;
const simEnv = { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test', PROMOTION_TOKEN_SECRET: 'x'.repeat(40) };
const content = new ContentService(database as any);
const promo = new PromotionService(database as any, null, content, { env: simEnv, now });
const ads = new AdsService(database as any, { env: simEnv, now });

const actor = (displayName: string, plan = 'Free') => ({ identityId: randomUUID(), accountId: randomUUID(), plan, displayName });
const brand = actor('Kinky Brand', 'Pro');
const brand2 = actor('Second Brand', 'Pro');
const brand3 = actor('Third Brand', 'Pro');
const brand4 = actor('Fourth Brand', 'Pro');
const member = actor('Ama Reader');
const staff = actor('Ads staff');
const osu = randomUUID();
const visitor = (n: number) => ({ accountId: null, context: { userAgent: 'Mozilla/5.0 visitor ' + n, address: '203.0.113.' + n, edgeCountry: 'GH' } });
const signedIn = (who: { accountId: string }) => ({ accountId: who.accountId, context: { userAgent: 'Mozilla/5.0 member', address: '198.51.100.7', edgeCountry: 'GH' } });
const today = () => new Date(clock).toISOString().slice(0, 10);
const plus = (days: number) => new Date(clock + days * DAY).toISOString().slice(0, 10);

async function topUp(who: { accountId: string }, minor: number) {
  await sql.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated) VALUES($1,$2,'top_up',$3,'GHS','wallet_topup',$4,true)", [randomUUID(), who.accountId, minor, randomUUID()]);
}
async function readyAsset(owner: { accountId: string }, kind: string) {
  const id = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,$3,'ready',$4,$5,$6,$7,$8,500,$9,now()+interval '1 hour')`,
  [id, owner.accountId, kind, `fixture-${id}`, `original/${id}`, `upload/${id}`, `review/${id}`, kind === 'audio' ? 'audio/mp4' : 'image/webp', kind === 'audio' ? 61 : null]);
  return id;
}
async function publishedPost(owner: typeof brand, caption: string, style: string | null = null) {
  const collection = (await content.createCollection(owner, { name: `Ads fixture ${randomUUID()}` })).collection;
  const { post } = await content.createPost(owner, {
    clientRequestId: randomUUID(), collectionId: collection.id, domainId: 'hair', placeId: osu,
    mediaIds: [await readyAsset(owner, 'image')], narrationId: await readyAsset(owner, 'audio'),
    narrationVisibility: 'public', caption, privateContext: '', rightsConfirmed: true,
  });
  await sql.query("UPDATE posts SET status='published',published_at=now(),style_category=$2 WHERE id=$1", [post.id, style]);
  return post.id as string;
}
/** Books as the page does: sees the price, then sends that quote's stamp back (M-211). */
async function buy(who: typeof brand, request: Record<string, unknown>): Promise<any> {
  return ads.book(who, { ...request, agreed: (await ads.quote(who, request) as any).agreed });
}
async function balance(who: { accountId: string }) {
  return Number((await sql.query('SELECT coalesce(sum(amount_minor),0)::text AS b FROM wallet_entries WHERE account_id=$1', [who.accountId])).rows[0].b);
}
/** Real traffic: n signed-out visitors open the page on each of the last `days` days. */
async function traffic(page: string, scope: string, visitors: number, days: number, extra: Record<string, unknown> = {}) {
  const start = clock;
  for (let d = days; d >= 1; d--) {
    clock = start - d * DAY;
    for (let v = 1; v <= visitors; v++) await ads.spot(visitor(v), { page, scope, ...extra });
  }
  clock = start;
}

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const account of [brand, brand2, brand3, brand4, member, staff]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://ads.example.test', account.identityId, account.accountId, account.displayName, `${account.identityId.slice(0, 8)}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [staff.identityId]);
  await sql.query(`INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source) VALUES($1,'Osu','Accra','GH','neighbourhood',true,'approved','test-fixture')`, [osu]);
  for (const who of [brand, brand2, brand3, brand4]) await topUp(who, 500_000);
});
after(async () => { await pg.close(); });

test('pricing math: seasons (also across the new year), rates rounded up, capacity and second prices', () => {
  const seasons = [{ name: 'December', from: '12-01', to: '12-31', percent: 130 }, { name: 'New year', from: '12-28', to: '01-03', percent: 150 }];
  assert.equal(seasonFor('2026-12-10', seasons)?.name, 'December');
  assert.equal(seasonFor('2026-12-30', seasons)?.percent, 150, 'the highest season wins');
  assert.equal(seasonFor('2027-01-02', seasons)?.name, 'New year');
  assert.equal(seasonFor('2027-06-01', seasons), null);
  assert.equal(dayRate(37500, [130]), 48750);
  assert.equal(dayRate(37500, [130, 120, 200]), 117000);
  assert.equal(dayRate(33333, [110]), 36667, 'rounded up, never below the floor');

  const co2 = dayState([{ mode: 'co', sharePercent: 100, tab: 'everyone' }, { mode: 'co', sharePercent: 100, tab: 'female' }], 'female', 3);
  assert.deepEqual([co2.co, co2.soldPercent], [2, 67]);
  assert.equal(capacityProblem(co2, 'co', 100, 3), null);
  assert.match(capacityProblem(dayState([...Array(3)].map(() => ({ mode: 'co', sharePercent: 100, tab: 'everyone' })), 'everyone', 3), 'co', 100, 3)!, /already has 3/);
  assert.match(capacityProblem(co2, 'exclusive', 100, 3)!, /share it/);
  assert.match(capacityProblem(co2, 'sov', 30, 3)!, /co-sponsors/);
  // A Men's-tab booking does not take room from the Women's tab.
  assert.equal(dayState([{ mode: 'exclusive', sharePercent: 100, tab: 'male' }], 'female', 3).exclusive, false);
  assert.match(capacityProblem(dayState([{ mode: 'sov', sharePercent: 70, tab: 'everyone' }], 'everyone', 3), 'sov', 40, 3)!, /30% of its views/);

  assert.deepEqual(secondPrices([60000, 50000, 40000], 2, 30000), [50001, 40001]);
  assert.deepEqual(secondPrices([60000], 3, 30000), [30000], 'alone, a bidder pays the floor');
  assert.deepEqual(secondPrices([60000, 20000], 3, 30000), [30000], 'bids below the floor never serve or set the price');
  assert.deepEqual(secondPrices([50000, 50000], 1, 30000), [50000], 'never above the own bid');

  assert.deepEqual(daysBetween('2027-01-01', '2027-01-10', [6, 0]), ['2027-01-02', '2027-01-03', '2027-01-09', '2027-01-10']);
  assert.throws(() => parseDays(['2027-01-01'], '2027-01-05', 1, 10), /past/);
  assert.throws(() => parseDays(['2027-02-30'], '2027-01-05', 1, 10), /YYYY-MM-DD/);
});

test('sponsor tokens are signed, carry the served price and cannot be changed', () => {
  const token = issueSponsorToken('s'.repeat(40), { sponsorshipId: randomUUID(), serveId: randomUUID(), issuedAt: clock, viewer: 'v'.repeat(22), chargeMicros: 41250 });
  assert.equal(readSponsorToken('s'.repeat(40), token)?.chargeMicros, 41250);
  const parts = token.split('.'); parts[5] = '1';
  assert.equal(readSponsorToken('s'.repeat(40), parts.join('.')), null);
  assert.equal(readSponsorToken('t'.repeat(40), token), null);
});

test('launch price: GHS 0.025 a view, approved by the owner (0078), and the ad spots are seeded', async () => {
  const promotion = (await sql.query("SELECT value FROM commercial_settings WHERE key='promotion'")).rows[0].value;
  assert.equal(promotion.baseImpressionMicros, 25000);
  assert.equal(promotion.basePriceApproved, true);
  const spots = (await sql.query('SELECT key FROM ad_spots ORDER BY key')).rows.map((row: any) => row.key);
  assert.ok(spots.includes('rankings') && spots.includes('hub:hair') && spots.includes('category:braids'));
  assert.equal(spotKeyFor('category', 'Silk press'), 'category:silk-press');
  assert.equal(spotKeyFor('hub', '../x'), null);
});

test('reach comes from real traffic, signed-out visitors included, averaged per day', async () => {
  await traffic('rankings', '', 10, 4, { tab: 'female' });
  await ads.spot(signedIn(member), { page: 'rankings', tab: 'female' });
  clock += DAY;
  const reach = await measuredReach(sql, { surfaces: ['rankings'], country: 'GH', tab: 'female', capPerDay: 3, trafficDays: 28, now: clock });
  assert.equal(reach.basis, 'measured');
  // 10 visitors on 4 days plus one member on one day, over the 5 days since traffic began.
  assert.equal(reach.visitorsPerDay, Math.round(41 / 5));
  assert.equal(reach.signedOutPercent, Math.round((10 / 11) * 100));
  const men = await measuredReach(sql, { surfaces: ['rankings'], country: 'GH', tab: 'male', capPerDay: 3, trafficDays: 28, now: clock });
  assert.equal(men.viewsPerDay, 0, 'the Men tab had no traffic');
  // Staff never count as traffic.
  const before = Number((await sql.query("SELECT count(*)::text AS n FROM ad_traffic WHERE viewer_key=$1", ['a:' + staff.accountId])).rows[0].n);
  await ads.spot(signedIn(staff), { page: 'rankings' });
  assert.equal(Number((await sql.query("SELECT count(*)::text AS n FROM ad_traffic WHERE viewer_key=$1", ['a:' + staff.accountId])).rows[0].n), before);
});

test('guaranteed co-sponsors: priced from traffic, paid from the wallet, reviewed, shown beside the list and capped per person', async () => {
  await traffic('hub', 'hair', 20, 7);
  const request = { spotKey: 'hub:hair', days: [plus(1), plus(2)], mode: 'co', country: 'GH', sponsorName: 'Kinky Brand', headline: 'Braiding hair that lasts', frequencyCap: 2 };
  const quote: any = await ads.quote(brand, request);
  assert.equal(quote.problems.length, 0);
  assert.equal(quote.reach.estimated, false);
  assert.equal(quote.reach.visitorsPerDay, 20);
  // January 21 is in "Back to school (January)"? No: that ends 01-15, so the floor x co-sponsor percent applies.
  assert.equal(quote.days[0].rateMicros, dayRate(37500, [100, DEFAULT_ADS_SETTINGS.coSponsorPercent]));
  assert.equal(quote.forecastViews, 40);
  assert.equal(quote.priceMinor, Math.max(1500, 2 * Math.ceil((20 * quote.days[0].rateMicros) / 10000)), 'never below the minimum budget');
  const before = await balance(brand);
  const booked: any = await buy(brand, request);
  assert.equal(booked.status, 'in_review');
  assert.equal(await balance(brand), before - quote.priceMinor);
  // Nothing shows before staff approve it.
  clock += DAY;
  assert.equal((await ads.spot(visitor(1), { page: 'hub', scope: 'hair' })).sponsors.length, 0);
  await ads.staffAct(staff, booked.id, { action: 'approve' });
  const served: any = await ads.spot(visitor(1), { page: 'hub', scope: 'hair' });
  assert.deepEqual(served.sponsors.map((s: any) => s.name), ['Kinky Brand']);
  assert.equal(served.rulesPath, '/help/rankings/');
  const view = { token: served.sponsors[0].token, visible: true, prerendered: false };
  assert.deepEqual(await ads.recordView(visitor(1), view), { counted: true });
  assert.equal((await ads.recordView(visitor(1), view)).reason, 'replayed_token');
  assert.equal((await ads.recordView(visitor(2), view)).reason, 'viewer_mismatch');
  assert.equal((await ads.recordView(signedIn(brand), view)).counted, false, 'the payer is never counted');
  const second: any = await ads.spot(visitor(1), { page: 'hub', scope: 'hair' });
  assert.equal((await ads.recordView(visitor(1), { token: second.sponsors[0].token, visible: true })).counted, true);
  // Frequency cap 2: the third time today it is not served to this person.
  assert.equal((await ads.spot(visitor(1), { page: 'hub', scope: 'hair' })).sponsors.length, 0);
  assert.equal((await ads.spot(visitor(3), { page: 'hub', scope: 'hair' })).sponsors.length, 1);
  assert.equal((await ads.recordClick(visitor(1), view)).counted, true);
  const mine: any = await ads.mine(brand);
  assert.deepEqual([mine.sponsorships[0].delivery.views, mine.sponsorships[0].delivery.clicks, mine.sponsorships[0].delivery.people], [2, 1, 1]);
});

test('capacity: three co-sponsors at most, exclusivity costs about double, share of voice cannot mix', async () => {
  const day = plus(5);
  const base = { spotKey: 'category:braids', days: [day], country: 'GH' };
  const exclusive: any = await ads.quote(brand, { ...base, mode: 'exclusive' });
  const co: any = await ads.quote(brand, { ...base, mode: 'co' });
  assert.equal(exclusive.days[0].rateMicros, dayRate(37500, [200]));
  assert.ok(exclusive.days[0].rateMicros > co.days[0].rateMicros * 3);
  for (const who of [brand, brand2, brand3]) await buy(who, { ...base, mode: 'co' });
  const full: any = await ads.quote(brand4, { ...base, mode: 'co' });
  assert.match(full.problems[0], /already has 3 sponsors/);
  await assert.rejects(buy(brand4, { ...base, mode: 'co' }), /not available/);
  assert.match((await ads.quote(brand4, { ...base, mode: 'exclusive' })).problems[0], /share it/);
  assert.match((await ads.quote(brand4, { ...base, mode: 'sov', sharePercent: 30 })).problems[0], /co-sponsors/);
  // Sell-through: once two of three places are sold, the day costs more.
  const day2 = plus(6);
  const fresh: any = await ads.quote(brand, { spotKey: 'category:braids', days: [day2], country: 'GH', mode: 'co' });
  await buy(brand, { spotKey: 'category:braids', days: [day2], country: 'GH', mode: 'co' });
  await buy(brand2, { spotKey: 'category:braids', days: [day2], country: 'GH', mode: 'co' });
  const later: any = await ads.quote(brand3, { spotKey: 'category:braids', days: [day2], country: 'GH', mode: 'co' });
  assert.equal(later.days[0].soldPercent, 67);
  assert.ok(later.days[0].rateMicros > fresh.days[0].rateMicros);
  // A cancelled booking frees its place and returns the money.
  const mine: any = await ads.mine(brand3);
  const cancelled: any = await ads.cancel(brand3, mine.sponsorships.find((s: any) => s.firstDay === day).id);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal((await ads.quote(brand4, { ...base, mode: 'co' })).problems.length, 0);
});

test('targeting: the Women tab only on Rankings, interests by page or by what members open, hours of the day', async () => {
  await assert.rejects(ads.quote(brand, { spotKey: 'hub:hair', days: [plus(8)], country: 'GH', tab: 'female' }), /Only the Rankings page/);
  await assert.rejects(ads.quote(brand, { spotKey: 'hub:hair', days: [plus(8)], country: 'GH', interests: ['Painting'] }), /interests/);
  const day = plus(8);
  const booked: any = await buy(brand2, { spotKey: 'rankings', days: [day], country: 'GH', tab: 'female', mode: 'exclusive', interests: ['Locs'], hours: [9, 10, 11] });
  await ads.staffAct(staff, booked.id, { action: 'approve' });
  const start = clock;
  clock = Date.parse(day + 'T10:30:00Z');
  assert.equal((await ads.spot(visitor(4), { page: 'rankings', tab: 'female' })).sponsors.length, 0, 'a signed-out visitor has no Locs interest');
  // A member who saved a Locs post matches.
  const post = await publishedPost(brand, 'Locs', 'Locs');
  {
    await sql.query('INSERT INTO post_saves(account_id,post_id) VALUES($1,$2)', [member.accountId, post]);
    assert.equal((await ads.spot(signedIn(member), { page: 'rankings', tab: 'female' })).sponsors.length, 1);
    assert.equal((await ads.spot(signedIn(member), { page: 'rankings', tab: 'male' })).sponsors.length, 0, 'not on the Men tab');
  }
  clock = Date.parse(day + 'T15:00:00Z');
  assert.equal((await ads.spot(signedIn(member), { page: 'rankings', tab: 'female' })).sponsors.length, 0, 'outside the chosen hours');
  clock = start;
});

test('bidding: only where staff switch it on; winners pay just above the next bid; unspent budget returns', async () => {
  const day = plus(12);
  const bid = (who: any, perThousand: string) => buy(who, { spotKey: 'category:wigs', days: [day], country: 'GH', pricing: 'best_effort', bidPerThousand: perThousand, budget: '20' });
  await assert.rejects(bid(brand, '60'), /Bidding is not open/);
  await ads.saveSpot(staff, 'category:wigs', { label: 'Wigs', maxSponsors: 1, floorMicros: 37500, biddingEnabled: true, active: true, fallbackDailyViews: 200 });
  await assert.rejects(bid(brand, '30'), /lowest bid/);
  const high: any = await bid(brand, '60');
  const low: any = await bid(brand2, '45');
  for (const id of [high.id, low.id]) await ads.staffAct(staff, id, { action: 'approve' });
  const start = clock;
  clock = Date.parse(day + 'T12:00:00Z');
  const served: any = await ads.spot(visitor(9), { page: 'category', scope: 'wigs' });
  assert.deepEqual(served.sponsors.map((s: any) => s.name), ['Kinky Brand'], 'one place: the highest bid wins');
  assert.equal(readSponsorToken(simEnv.PROMOTION_TOKEN_SECRET, served.sponsors[0].token)?.chargeMicros, 45001, 'second price: just above GHS 45 per 1,000');
  await ads.recordView(visitor(9), { token: served.sponsors[0].token, visible: true });
  clock = Date.parse(day + 'T00:00:00Z') + 2 * DAY;
  const before = await balance(brand);
  const tick: any = await ads.tick();
  assert.ok(tick.finished >= 2);
  const credit = 2000 - Math.ceil(45001 / 10000);
  assert.equal(await balance(brand), before + credit, 'the unspent budget is back in the wallet');
  clock = start;
});

test('a guaranteed run that falls short is extended at no cost, then finishes', async () => {
  const day = plus(15);
  const booked: any = await buy(brand4, { spotKey: 'category:natural', days: [day], country: 'GH', mode: 'co' });
  await ads.staffAct(staff, booked.id, { action: 'approve' });
  const start = clock;
  clock = Date.parse(day + 'T00:00:00Z') + DAY + 3600_000;
  assert.equal((await ads.tick()).extended, 1);
  const extended: any = await ads.sponsorship(brand4, booked.id);
  assert.equal(extended.extensionsUsed, 1);
  assert.ok(extended.days.length > 1);
  clock = start;
});

test('declining credits the full payment; staff and money stay apart from Rankings order', async () => {
  const booked: any = await buy(brand, { spotKey: 'category:cuts', days: [plus(20)], country: 'GH', mode: 'co' });
  const before = await balance(brand);
  await assert.rejects(ads.staffAct(staff, booked.id, { action: 'decline' }), /reason/);
  await ads.staffAct(staff, booked.id, { action: 'decline', reason: 'Product claims need an FDA number' });
  assert.equal(await balance(brand), before + booked.priceMinor);
  await assert.rejects(ads.staffAct(member, booked.id, { action: 'approve' }), /staff role/);
  const view: any = await ads.adminView(staff);
  assert.ok(view.traffic.some((row: any) => row.surface === 'rankings' && row.visitorsPerDay > 0));
});

test('Promote: interest and hour targeting, a weekly cap, and people lists for own posts only', async () => {
  await sql.query("UPDATE commercial_settings SET value=jsonb_set(value,'{requireMeasuredAudience}','false') WHERE key='promotion'");
  const own = await publishedPost(brand3, 'Braids for school', 'Braids');
  const others = await publishedPost(brand4, 'Wig install', 'Wigs');
  await sql.query('UPDATE accounts SET allow_promotion=true WHERE id=$1', [brand4.accountId]);
  await assert.rejects(promo.quote(brand3, { postId: own, country: 'GH', budget: '15', interests: ['Nope'] }), /interests/);
  await assert.rejects(promo.quote(brand3, { postId: others, country: 'GH', budget: '15', placements: ['people'] }), /own posts/);
  const quote: any = await promo.quote(brand3, { postId: own, country: 'GH', budget: '15', placements: ['people', 'feed'], interests: ['Braids'], hours: [8, 9, 10], frequencyCap: 2 });
  assert.equal(quote.reach.basis === 'measured' || quote.reach.basis === 'none', true);
  assert.deepEqual(quote.targeting, { interests: ['Braids'], hours: [8, 9, 10], frequencyCap: 2, placements: ['people', 'feed'] });
  const draft: any = await promo.create(brand3, { postId: own, country: 'GH', budget: '15', placements: ['people', 'feed'], interests: ['Braids'], hours: [8, 9, 10], frequencyCap: 2 });
  await promo.checkout(brand3, draft.id);
  await promo.simulatePayment(brand3, draft.id);
  await promo.staffAct(staff, draft.id, { action: 'approve' });
  const start = clock;
  clock = Date.parse(plus(1) + 'T09:00:00Z');
  const ask = (viewer: any, placement: string, category?: string) => promo.sponsoredFor({ q: '', area: '', domain: 'all', filtered: false, placement, category, viewerAccountId: viewer.accountId ?? undefined, context: viewer.context, match: async (ids: string[]) => ids });
  assert.equal((await ask(visitor(30), 'people')).length, 0, 'a signed-out visitor has no Braids interest');
  assert.equal((await ask(visitor(30), 'people', 'Braids')).length, 1, 'a Braids page matches everyone on it');
  assert.equal((await ask(visitor(30), 'search', 'Braids')).length, 0, 'not chosen for Explore');
  await sql.query('INSERT INTO post_saves(account_id,post_id) VALUES($1,$2)', [member.accountId, own]);
  const people: any = await content.listPeople({}, member.accountId, { covers: true, sponsored: true, context: signedIn(member).context });
  assert.equal(people.sponsored.length, 1);
  assert.equal(people.sponsored[0].person.id, brand3.accountId, 'shown as the creator’s ordinary card');
  assert.equal(people.sponsoredEvery, DEFAULT_ADS_SETTINGS.listEvery);
  clock = Date.parse(today() + 'T14:00:00Z'); // same day, afternoon
  assert.equal((await ask(visitor(30), 'people', 'Braids')).length, 0, 'outside the chosen hours');
  clock = start;
});

test('M-211: a sponsorship is booked only at the price and views that were shown', async () => {
  await topUp(brand, 5_000_000); await topUp(brand2, 5_000_000);
  const request = { spotKey: 'category:colour', days: [plus(20)], country: 'GH', mode: 'co' };
  const before = await balance(brand);
  const refused = (code: string, text: RegExp) => (error: any) => error.getStatus() === 409 && error.getResponse().error === code && text.test(error.getResponse().message);
  await assert.rejects(ads.book(brand, request), refused('sponsor_quote_changed', /Refresh this page/));
  const shown: any = await ads.quote(brand, request);
  // Staff raise the floor price while the buyer reads.
  await sql.query("UPDATE ad_spots SET floor_micros=floor_micros*20 WHERE key='category:colour'");
  await assert.rejects(ads.book(brand, { ...request, agreed: shown.agreed }), refused('sponsor_quote_changed', /Nothing was charged/));
  const again: any = await ads.quote(brand, request);
  assert.ok(again.priceMinor > shown.priceMinor);
  // The stamp belongs to these exact choices and to this buyer.
  await assert.rejects(ads.book(brand, { ...request, headline: 'Something else', agreed: again.agreed }), refused('sponsor_quote_changed', /changed since/));
  await assert.rejects(ads.book(brand2, { ...request, agreed: again.agreed }), refused('sponsor_quote_changed', /changed since/));
  clock += 16 * 60_000;
  await assert.rejects(ads.book(brand, { ...request, agreed: again.agreed }), refused('sponsor_quote_changed', /a while ago/));
  assert.equal(await balance(brand), before, 'nothing was charged');
  const booked: any = await buy(brand, request);
  assert.equal(booked.priceMinor, again.priceMinor);
  assert.equal(await balance(brand), before - again.priceMinor);
});

test('M-211: a repeated booking request pays once and answers with the first booking', async () => {
  const request = { spotKey: 'category:wigs', days: [plus(21)], country: 'GH', mode: 'co' };
  const before = await balance(brand);
  const { agreed, priceMinor }: any = await ads.quote(brand, request);
  const [one, two] = await Promise.all([ads.book(brand, { ...request, agreed }), ads.book(brand, { ...request, agreed })]) as any[];
  assert.equal(one.id, agreed.id);
  assert.equal(two.id, agreed.id);
  // An answer lost for longer than a quote lasts, with prices changed since: still the first booking.
  clock += 40 * 60_000;
  await sql.query("UPDATE ad_spots SET floor_micros=floor_micros*2 WHERE key='category:wigs'");
  assert.equal((await ads.book(brand, { ...request, agreed }) as any).id, agreed.id);
  assert.equal(await balance(brand), before - priceMinor, 'paid once');
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM wallet_entries WHERE reference_id=$1", [agreed.id])).rows[0].n, 1);
  // Somebody else's id, or the same id for other choices, finds nothing.
  await assert.rejects(ads.book(brand2, { ...request, agreed }), /changed since/);
  await assert.rejects(ads.book(brand, { ...request, agreed: { ...agreed, digest: 'x' } }), /changed since/);
  await ads.cancel(brand, agreed.id);
  await assert.rejects(ads.book(brand, { ...request, agreed }), /You cancelled this booking/);
  assert.equal(await balance(brand), before);
});
