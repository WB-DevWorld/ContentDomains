import 'reflect-metadata';
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ContentService } from '../dist/content/content.service.js';
import { BillingController } from '../dist/billing/billing.controller.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { extraSeatsView } from '../dist/billing/extra-seats.js';
import { DEFAULT_SALES_COUNTRIES, loadSalesCountries, notSoldTo, parseSalesCountries, requireSold, soldIn } from '../dist/billing/sales-countries.js';
import { CountriesService } from '../dist/countries/countries.js';
import { IntelligenceController } from '../dist/intelligence/intelligence.controller.js';
import { IntelligenceService } from '../dist/intelligence/intelligence.service.js';
import { AdsController } from '../dist/promotions/ads.controller.js';
import { AdsService } from '../dist/promotions/ads.service.js';
import { PromotionController } from '../dist/promotions/promotion.controller.js';
import { PromotionService } from '../dist/promotions/promotion.service.js';
import { WalletController } from '../dist/wallet/wallet.controller.js';
import { WalletService } from '../dist/wallet/wallet.service.js';

// M-235: plans, promotions and ads are each sold country by country, and the server refuses the payment.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const env = { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test', PROMOTION_TOKEN_SECRET: 'x'.repeat(40) };
const content = new ContentService(database);
const billing: any = new BillingService(database, { env });
const wallet: any = new WalletService(database, billing, { env });
const promo: any = new PromotionService(database, null, content, { env });
const ads: any = new AdsService(database, { env });
const intel: any = new IntelligenceService(database, { env });
const countries: any = new CountriesService(database);

const actor = (displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName });
const admin = actor('Admin'), ama = actor('Ama in Accra'), wanjiru = actor('Wanjiru in Nairobi'), nobody = actor('No country'), curated = actor('Curated');
const team = { identityId: wanjiru.identityId, accountId: randomUUID(), plan: 'Free', displayName: 'Nairobi salon' };
const osu = randomUUID();
const REFUSED = { status: 403, message: /aren’t sold .*yet.*Nothing was charged/ };
const refuses = (work: Promise<unknown>, country = 'Kenya') => assert.rejects(work, (error: any) => {
  assert.equal(error.getStatus(), REFUSED.status, error.message);
  assert.equal(error.getResponse().error, 'not_sold_here');
  assert.match(error.message, REFUSED.message);
  assert.ok(error.message.includes(country), error.message);
  return true;
});
const save = (open: Partial<typeof DEFAULT_SALES_COUNTRIES.open>, unknown = {}) => sql.query(
  "INSERT INTO commercial_settings(key,value) VALUES('sales_countries',$1::jsonb) ON CONFLICT (key) DO UPDATE SET value=excluded.value,updated_at=clock_timestamp()",
  [JSON.stringify({ open: { ...DEFAULT_SALES_COUNTRIES.open, ...open }, unknown: { ...DEFAULT_SALES_COUNTRIES.unknown, ...unknown } })]);
const everywhere = ['GH', 'KE'];
const money = async (who: { accountId: string }) => Number((await sql.query('SELECT coalesce(sum(amount_minor),0)::text AS b FROM wallet_entries WHERE account_id=$1', [who.accountId])).rows[0].b);
async function ready(owner: typeof ama, kind: string) {
  const id = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,$3,'ready',$4,$5,$6,$7,$8,500,$9,now()+interval '1 hour')`,
  [id, owner.accountId, kind, `f-${id}`, `o/${id}`, `u/${id}`, `r/${id}`, kind === 'audio' ? 'audio/mp4' : 'image/webp', kind === 'audio' ? 61 : null]);
  return id;
}
async function published(owner: typeof ama) {
  const collection = (await content.createCollection(owner, { name: `Looks ${randomUUID()}` })).collection;
  const { post } = await content.createPost(owner, { clientRequestId: randomUUID(), collectionId: collection.id, domainId: 'hair', placeId: osu, mediaIds: [await ready(owner, 'image')], narrationId: await ready(owner, 'audio'), narrationVisibility: 'public', caption: 'Fresh braids', privateContext: '', rightsConfirmed: true });
  await sql.query("UPDATE posts SET status='published',published_at=now() WHERE id=$1", [post.id]);
  return post.id as string;
}
let post = '';

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  await sql.query("UPDATE commercial_settings SET value=value||'{\"checkoutEnabled\":true}'::jsonb WHERE key='billing'");
  for (const [who, country] of [[admin, 'GH'], [ama, 'GH'], [wanjiru, 'KE'], [nobody, null], [curated, 'KE']] as const) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan,country) VALUES($1,'personal',$2,'Free',$3)", [who.accountId, who.displayName, country]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [who.identityId, 'https://s.example.test', who.identityId, who.accountId, who.displayName, `${who.identityId.slice(0, 8)}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [who.identityId, who.accountId]);
  }
  await sql.query('UPDATE accounts SET managed=true WHERE id=$1', [curated.accountId]);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
  // The organisation keeps no country of its own: it goes by its owner's.
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,accesslobby_organization_id) VALUES($1,'organization',$2,'Free',$3)", [team.accountId, team.displayName, randomUUID()]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [team.identityId, team.accountId]);
  await sql.query("INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source) VALUES($1,'Osu','Accra','GH','neighbourhood',true,'approved','test-fixture')", [osu]);
  for (const who of [ama, wanjiru, team]) await sql.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated) VALUES($1,$2,'top_up',200000,'GHS','wallet_topup',$3,true)", [randomUUID(), who.accountId, randomUUID()]);
  post = await published(wanjiru);
});
beforeEach(async () => { await sql.query("DELETE FROM commercial_settings WHERE key='sales_countries'"); });
after(async () => { await pg.close(); });

test('Ghana sells until an admin says more; each thing has its own switch and every known country must sell it', () => {
  const start = DEFAULT_SALES_COUNTRIES;
  for (const sale of ['plans', 'promotions', 'ads'] as const) {
    assert.equal(soldIn(start, sale, ['GH', 'GH']).sold, true);
    assert.deepEqual(soldIn(start, sale, ['KE']), { sold: false, closedIn: 'KE' });
    assert.deepEqual(soldIn(start, sale, ['GH', 'KE']), { sold: false, closedIn: 'KE' }, 'a changed setting does not open it');
    assert.equal(soldIn(start, sale, [null, 'GH']).sold, true);
    assert.equal(soldIn(start, sale, [null, null]).sold, true, 'an unknown country counts as Ghana');
  }
  const ads = { ...start, open: { ...start.open, ads: ['GH', 'KE'] }, unknown: { ...start.unknown, ads: false } };
  assert.deepEqual([soldIn(ads, 'ads', ['KE']).sold, soldIn(ads, 'plans', ['KE']).sold, soldIn(ads, 'ads', [null]).sold], [true, false, false]);
});

test('what is saved is checked, and something unreadable sells nothing', async () => {
  assert.deepEqual(parseSalesCountries({ open: { plans: ['KE', 'GH', 'KE'], promotions: [], ads: ['GH'] }, unknown: DEFAULT_SALES_COUNTRIES.unknown }).open, { plans: ['GH', 'KE'], promotions: [], ads: ['GH'] });
  const ok = DEFAULT_SALES_COUNTRIES;
  for (const bad of [null, [], {}, { open: ok.open }, { ...ok, open: { ...ok.open, ads: 'GH' } }, { ...ok, open: { ...ok.open, plans: ['Ghana'] } }, { ...ok, open: { ...ok.open, plans: ['XX'] } }, { ...ok, unknown: { ...ok.unknown, ads: 'yes' } }]) assert.throws(() => parseSalesCountries(bad));
  await sql.query("INSERT INTO commercial_settings(key,value) VALUES('sales_countries','\"on\"'::jsonb)");
  assert.deepEqual(Object.keys(await notSoldTo(sql as any, ama)).sort(), ['ads', 'plans', 'promotions']);
});

test('with Kenya off a Kenyan member cannot buy a plan in any way, and Ghana still can', async () => {
  const before = await money(wanjiru);
  await refuses(billing.choose(wanjiru, { plan: 'Basic', interval: 'monthly' }));
  await refuses(billing.choose(wanjiru, { plan: 'Basic', interval: 'monthly', payWith: 'wallet' }));
  assert.equal(await money(wanjiru), before);
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM billing_invoices')).rows[0].n, 0);
  const view = await billing.mine(wanjiru);
  assert.deepEqual([view.checkout.soldHere, view.checkout.available], [false, false]);
  assert.match(view.checkout.reason, /^Plans aren’t sold in Kenya yet\. Everything free works as usual\. Your account says Kenya\. If that’s wrong, change it in Account, under Country and currency\.$/);
  // Ghana, and then Kenya once it is opened, pay as before.
  assert.equal((await billing.choose(ama, { plan: 'Basic', interval: 'monthly' })).action, 'pay');
  assert.equal((await billing.mine(ama)).checkout.soldHere, true);
  await save({ plans: everywhere });
  assert.equal((await billing.choose(wanjiru, { plan: 'Basic', interval: 'monthly', payWith: 'wallet' })).action, 'paid');
  // Closed again: what was paid stays, and moving down never needs a sale.
  await save({});
  assert.equal((await billing.mine(wanjiru)).plan, 'Basic');
  assert.equal((await billing.choose(wanjiru, { plan: 'Free', interval: 'monthly' })).action, 'schedule');
});

test('the country of the request counts beside the account’s own, and the account’s own setting opens nothing', async () => {
  await refuses(requireSold(sql as any, { ...ama, seenIn: 'KE' }, 'plans'));
  await refuses(requireSold(sql as any, { ...nobody, seenIn: 'KE' }, 'plans'));
  await refuses(requireSold(sql as any, { ...wanjiru, seenIn: 'GH' }, 'plans'));
  await requireSold(sql as any, { ...ama, seenIn: 'GH' }, 'plans');
  await requireSold(sql as any, { ...nobody, seenIn: null }, 'plans');
  await save({}, { plans: false });
  await refuses(requireSold(sql as any, nobody, 'plans'), 'where you are');
  // Guests go by the request alone.
  assert.equal((await billing.catalog('KE')).checkout.soldHere, false);
  assert.equal((await billing.catalog('GH')).checkout.soldHere, true);
  assert.equal((await ads.catalogue({ seenIn: 'KE' })).checkout.soldHere, false);
  assert.equal((await intel.catalog('KE')).checkout.soldHere, false);
});

test('a country that sign-in only guessed stops nobody who is somewhere else now; one the member chose still counts', async () => {
  const guess = (source: string | null) => sql.query('UPDATE accounts SET country_source=$2 WHERE id=$1', [wanjiru.accountId, source]);
  const why = async (buyer: any) => (await notSoldTo(sql as any, buyer)).plans?.reason ?? null;
  try {
    await guess('network');
    // Seen in Ghana now: the plan, promotions and the wallet are all open, also for the organisation that goes by this person.
    const here = { ...wanjiru, seenIn: 'GH' };
    assert.deepEqual(await notSoldTo(sql as any, here), {});
    assert.deepEqual(await notSoldTo(sql as any, { ...team, seenIn: 'GH' }), {});
    assert.equal((await wallet.view(here)).topUp.available, true);
    // Still in Kenya, or not seen anywhere: refused, and only the second can be the account's fault.
    assert.equal(await why({ ...wanjiru, seenIn: 'KE' }), 'Plans aren’t sold in Kenya yet. Everything free works as usual.');
    assert.match((await why(wanjiru))!, /Your account says Kenya\. If that’s wrong, change it in Account/);
    // Saving only the currency sends the same country along, and it stays a guess; another country is a choice.
    const saving = async (country: string) => (await countries.saveMine(wanjiru, { country, currency: 'GHS', timeZone: null })).countrySource;
    assert.equal(await saving('KE'), 'network');
    assert.deepEqual(await notSoldTo(sql as any, here), {});
    assert.equal(await saving('NG'), 'member');
    assert.equal(await saving('KE'), 'member');
    // Chosen by the member or staff: it counts beside the request, and the answer says where to change it.
    for (const source of ['member', 'staff']) {
      await guess(source);
      assert.match((await why(here))!, /sold in Kenya yet.*Your account says Kenya/);
      assert.match((await wallet.view(here)).topUp.reason, /can’t add money yet, because Matlao sells nothing in the country on your account.*Your account says Kenya/);
    }
  } finally { await guess(null); }
  // A guess of Ghana opens nothing for somebody seen in Kenya.
  await sql.query("UPDATE accounts SET country_source='network' WHERE id=$1", [ama.accountId]);
  await refuses(requireSold(sql as any, { ...ama, seenIn: 'KE' }, 'plans'));
  await sql.query('UPDATE accounts SET country_source=NULL WHERE id=$1', [ama.accountId]);
});

test('an organisation goes by the person acting for it; accounts Matlao runs are not held back', async () => {
  await refuses(requireSold(sql as any, team, 'promotions'));
  await requireSold(sql as any, { ...curated, seenIn: 'KE' }, 'promotions');
  await sql.query("INSERT INTO commercial_settings(key,value) VALUES('business',$1::jsonb) ON CONFLICT (key) DO UPDATE SET value=excluded.value",
    [JSON.stringify({ promoteCreditMinor: { Pro: 3000, Max: 10000, Ultra: 25000 }, extraSeatMinor: 2000, extraSeatsOnSale: true })]);
  const seats = { id: randomUUID(), seats: 1, months: 1, totalMinor: 2000 };
  await refuses(billing.buyExtraSeats(team, seats));
  assert.equal(await extraSeatsView(sql as any, team), null, 'nothing is offered');
  await save({ plans: everywhere });
  await billing.buyExtraSeats(team, seats);
  await save({});
  await billing.buyExtraSeats(team, seats); // The same request again is answered with what it bought.
  assert.equal((await extraSeatsView(sql as any, team) as any).onSale, false);
});

test('promotions: no way of paying works where they are closed, and plans being open changes nothing', async () => {
  await sql.query("UPDATE commercial_settings SET value=value||'{\"requireMeasuredAudience\":false}'::jsonb WHERE key='promotion'");
  await save({ plans: everywhere, ads: everywhere });
  const before = await money(wanjiru);
  const draft = await promo.create(wanjiru, { postId: post, country: 'GH', budget: '15' });
  const bundle = { postIds: [post], targets: [{ country: 'GH' }], budget: '15' };
  const quote = await promo.bundleQuote(wanjiru, bundle);
  assert.equal(quote.checkout.soldHere, false);
  await refuses(promo.checkout(wanjiru, draft.id));
  await refuses(promo.payFromWallet(wanjiru, draft.id));
  await refuses(promo.payFromCredit(wanjiru, draft.id));
  for (const way of ['wallet', 'checkout']) await refuses(promo.buyBundle(wanjiru, { ...bundle, agreed: quote.agreed }, way));
  assert.equal(await money(wanjiru), before);
  assert.match((await promo.mine(wanjiru)).checkout.reason, /^Promotions aren’t sold in Kenya yet/);
  // Opened in Kenya: the draft can be paid. Closed again: what was paid goes on, and the same bundle request gets its first answer.
  await save({ promotions: everywhere });
  assert.equal((await promo.payFromWallet(wanjiru, draft.id)).status, 'in_review');
  const bought = await promo.buyBundle(wanjiru, { ...bundle, agreed: quote.agreed }, 'wallet');
  await save({});
  assert.equal((await promo.buyBundle(wanjiru, { ...bundle, agreed: quote.agreed }, 'wallet')).bundleId, bought.bundleId);
  assert.equal((await promo.campaign(wanjiru, draft.id)).status, 'in_review');
});

test('sponsored pages have their own switch', async () => {
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const ask = { spotKey: 'rankings:home', start: day(2), end: day(4), country: 'GH', mode: 'co', sponsorName: 'Salon', headline: 'Braids' };
  const spot = (await ads.catalogue({ seenIn: 'GH' })).spots[0].key;
  await sql.query("UPDATE commercial_settings SET value=value||'{\"enabled\":true}'::jsonb WHERE key='ads'");
  await save({ plans: everywhere, promotions: everywhere });
  const before = await money(wanjiru);
  await refuses(ads.book(wanjiru, { ...ask, spotKey: spot, agreed: { id: randomUUID(), at: new Date().toISOString(), digest: 'x' } }));
  assert.equal(await money(wanjiru), before);
  assert.match((await ads.catalogue(wanjiru)).checkout.reason, /^Sponsored pages aren’t sold in Kenya yet/);
  assert.equal((await ads.catalogue(ama)).checkout.soldHere, true);
});

test('Data & Intelligence plans follow the plans switch', async () => {
  const ask = { plan: 'pro', months: 1, billTo: { name: 'Wanjiru', organisation: 'Salon', address: 'Nairobi', taxId: '', email: 'w@example.test' } };
  await refuses(intel.checkout(wanjiru, ask));
  assert.equal((await intel.mine(wanjiru)).checkout.soldHere, false);
  await save({ plans: everywhere });
  assert.equal((await intel.mine(wanjiru)).checkout.soldHere, true);
  await intel.checkout(wanjiru, ask).then(() => undefined, (error: any) => assert.notEqual(error.getResponse().error, 'not_sold_here'));
});

test('the wallet takes no money where it could buy nothing', async () => {
  const ask = { amount: '20', acceptRules: true };
  await assert.rejects(wallet.startTopUp(wanjiru, ask), (error: any) => error.getResponse().error === 'not_sold_here');
  const view = await wallet.view(wanjiru);
  assert.deepEqual([view.topUp.available, view.payPlans, view.payPromotions], [false, false, false]);
  // The owner of a connected store pays its fees from the wallet, so they can always add money.
  await sql.query("INSERT INTO shop_store_terms(store_key,owner_account_id) VALUES('nairobi',$1)", [wanjiru.accountId]);
  assert.equal((await wallet.view(wanjiru)).topUp.available, true);
  await sql.query("DELETE FROM shop_store_terms WHERE store_key='nairobi'");
  await save({ ads: everywhere });
  const one = await wallet.view(wanjiru);
  assert.deepEqual([one.topUp.available, one.payPlans, one.payPromotions], [true, false, true]);
  await wallet.startTopUp(wanjiru, ask);
});

test('an admin saves it on Countries, apart from the shop, with a check for somebody else’s save', async () => {
  const shop = "SELECT count(*)::int AS n FROM commercial_settings WHERE key IN ('shop_visibility','countries','promotion')";
  const others = (await sql.query(shop)).rows[0].n;
  const page = await countries.admin(admin, false, 'GH');
  assert.deepEqual([page.sales, page.seenIn], [{ settings: DEFAULT_SALES_COUNTRIES, updatedAt: null }, { code: 'GH', name: 'Ghana' }]);
  assert.equal((await countries.admin(admin, false)).seenIn, null);
  const next = { ...DEFAULT_SALES_COUNTRIES, open: { ...DEFAULT_SALES_COUNTRIES.open, plans: everywhere } };
  await assert.rejects(countries.saveSales(ama, { ...next, updatedAt: null }), /admin role/);
  const saved = await countries.saveSales(admin, { ...next, updatedAt: null });
  assert.deepEqual(saved, await loadSalesCountries(sql as any));
  await assert.rejects(countries.saveSales(admin, { ...next, updatedAt: null }), /Somebody else changed this/);
  await countries.saveSales(admin, { ...DEFAULT_SALES_COUNTRIES, updatedAt: saved.updatedAt });
  const events = (await sql.query("SELECT metadata FROM audit_events WHERE action='admin.sales_countries' ORDER BY created_at")).rows;
  assert.deepEqual([events.length, events[0].metadata.before, events[1].metadata.before.open.plans], [2, null, everywhere]);
  assert.equal((await sql.query(shop)).rows[0].n, others);
});

test('every address that shows or takes a payment passes on the country of the request', async () => {
  process.env.AUTH_TRUST_CF_CONNECTING_IP = 'true';
  try {
    const request: any = { headers: { 'cf-ipcountry': 'KE' } };
    const auth: any = { requireAccount: async () => ({ ...ama }), assertMutation: async () => ({ ...ama }) };
    const seen: [string, unknown][] = [];
    const service: any = new Proxy({}, { get: (_, name) => (buyer: any) => { seen.push([String(name), buyer?.seenIn ?? buyer]); } });
    const calls: [any, string[]][] = [
      [new BillingController(service, auth), ['catalog', 'mine', 'choose', 'buyExtraSeats']],
      [new PromotionController(service, auth), ['mine', 'quote', 'checkout', 'payFromWallet', 'payFromCredit', 'bundleQuote', 'bundleWallet', 'bundleCheckout']],
      [new AdsController(service, auth), ['catalogue', 'quote', 'book']],
      [new IntelligenceController(service, auth), ['catalog', 'mine', 'checkout']],
      [new WalletController(service, auth), ['view', 'topUp']],
    ];
    for (const [controller, names] of calls) for (const name of names) await controller[name](request, {}, {});
    assert.equal(seen.length, 20);
    for (const [name, country] of seen) assert.equal(country, 'KE', name);
  } finally { delete process.env.AUTH_TRUST_CF_CONNECTING_IP; }
});
