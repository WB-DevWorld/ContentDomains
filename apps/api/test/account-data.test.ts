import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContentService } from '../dist/content/content.service.js';
import { ContentEngagementService } from '../dist/content/content.engagement.js';
import { AccountDataService, purgeDueAccounts, restoreAccount, DELETED_NAME, EXPORT_NOTE } from '../dist/content/account-data.js';
import { PromotionService } from '../dist/promotions/promotion.service.js';

const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const content = new ContentService(database as any);
const engagement = new ContentEngagementService(database as any, content);
const data = new AccountDataService(database as any);
const actor = (plan: string, displayName: string, kind = 'personal') => ({ identityId: randomUUID(), accountId: randomUUID(), plan, displayName, kind });
const member = actor('Pro', 'Leaving member'), friend = actor('Pro', 'Staying friend'), org = actor('Pro', 'A studio', 'organization');
const placeId = randomUUID();
let friendPost = '', ownPost = '', ownAsset = '';

before(async () => {
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) await pg.exec(await readFile(new URL(file, migrations), 'utf8'));
  for (const person of [member, friend, org]) {
    await sql.query('INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,$2,$3,$4)', [person.accountId, person.kind, person.displayName, person.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://data.example.test', person.identityId, person.accountId, person.displayName]);
  }
  await sql.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,'Data test neighbourhood','GH','neighbourhood',true,'approved','test-fixture')", [placeId]);
  const post = async (owner: typeof member) => {
    const collection = randomUUID(), asset = randomUUID(), id = randomUUID();
    await sql.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [collection, owner.accountId, 'Collection ' + id.slice(0, 6)]);
    await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
      VALUES($1,$2,'audio','ready','fixture.m4a',$3,$4,'audio/mp4',500,61,now()+interval '1 hour')`, [asset, owner.accountId, 'original/' + asset, 'upload/' + asset]);
    await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status,published_at)
      VALUES($1,$2,$3,'f',$4,$5,'A caption','PRIVATE NOTES',$6,'published',now())`, [id, owner.accountId, randomUUID(), collection, placeId, asset]);
    return { id, asset };
  };
  friendPost = (await post(friend)).id;
  const mine = await post(member); ownPost = mine.id; ownAsset = mine.asset;
  await sql.query("UPDATE accounts SET handle='leaving_member',bio='About me' WHERE id=$1", [member.accountId]);
});
after(async () => { await pg.close(); });

test('members download their own data', async () => {
  await engagement.createComment(member, friendPost, { message: 'A comment I wrote.', clientRequestId: randomUUID() });
  await engagement.setFollow(member, friend.accountId, true);
  await engagement.setFollow(friend, member.accountId, true);
  await engagement.setSave(member, friendPost, true);
  const exported: any = await data.exportData(member);
  assert.equal(exported.format, 'matlao-export-1');
  assert.equal(exported.account.handle, 'leaving_member');
  assert.deepEqual(exported.posts.map((p: any) => [p.id, p.privateContext]), [[ownPost, 'PRIVATE NOTES']]);
  assert.deepEqual(exported.media.map((m: any) => m.id), [ownAsset]);
  assert.deepEqual(exported.comments.map((c: any) => c.body), ['A comment I wrote.']);
  assert.deepEqual(exported.following.map((f: any) => f.displayName), [friend.displayName]);
  assert.equal(exported.followerCount, 1);
  assert.deepEqual(exported.saved.map((s: any) => s.postId), [friendPost]);
  // Another member's private notes and identity never appear.
  const text = JSON.stringify(exported);
  assert.equal(text.includes(friend.identityId), false);
  assert.equal(exported.posts.some((p: any) => p.id === friendPost), false);
});

/** Tables that name an account but are not in the download, each for a reason. */
const NOT_IN_DOWNLOAD: Record<string, string[]> = {
  'whether the one email about a paid order was sent; the order itself is in the download': ['shop_order_emails'],
  'counters and switches Matlao works with, holding nothing a member wrote or chose': ['account_follow_grace', 'usage_events', 'write_limit_counts', 'push_sends', 'promote_plan_credits', 'featured_activations'],
  'who saw or opened something, used only as counts (the download says so)': ['commerce_events', 'ad_sponsor_views', 'featured_appearances', 'shop_store_clicks'],
  'the same payment is in the download from its own list': ['paystack_transactions'],
  'copies of files that are listed under media': ['media_placements'],
  'names in a comment, which holds them already': ['comment_mentions'],
  'a name kept free for its owner; the current one is in account': ['handle_holds'],
  'who brought whom: the other person is not theirs to download, the count is': ['invite_codes'],
  'terms of a connected store, agreed with staff': ['shop_store_terms'],
  'work of staff': ['article_versions', 'content_domains', 'keyword_batches', 'place_duplicate_dismissals', 'place_reviews', 'platform_secrets', 'platform_settings', 'post_reviews', 'ranking_lists', 'staff_requests', 'staff_roles'],
  'the security record, answered by support on request': ['audit_events'],
};

test('every table that names an account is in the download, or left out for a stated reason (M-193)', async () => {
  const asked: string[] = [];
  const watching = { ...database, query: (statement: string, params?: unknown[]) => { asked.push(statement); return sql.query(statement, params); } };
  await new AccountDataService(watching as any).exportData(member);
  const read = new Set(Array.from(asked.join(' ').matchAll(/(?:FROM|JOIN)\s+([a-z_]+)/g), (found) => found[1]));
  const naming = (await sql.query(`SELECT DISTINCT c.relname AS name FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
    WHERE c.relkind='r' AND c.relnamespace='public'::regnamespace AND (a.attname ~ '(account_id|identity_id)$'
      OR EXISTS(SELECT 1 FROM pg_constraint k WHERE k.contype='f' AND k.conrelid=c.oid AND a.attnum=ANY(k.conkey) AND k.confrelid IN ('accounts'::regclass,'identities'::regclass)))`)).rows.map((row: any) => row.name as string);
  assert.ok(naming.length > 60, String(naming.length));
  const left = new Set(Object.values(NOT_IN_DOWNLOAD).flat());
  assert.deepEqual(naming.filter((name) => !read.has(name) && !left.has(name)).sort(), [], 'add the table to exportData, or to NOT_IN_DOWNLOAD with the reason');
  assert.deepEqual([...left].filter((name) => read.has(name) || !naming.includes(name)).sort(), [], 'no longer left out');
});

test('the download holds the draft, plan and people a member shares with, and nothing of theirs (M-193)', async () => {
  await sql.query("INSERT INTO post_drafts(account_id,generation,version,caption,private_context) VALUES($1,$2,1,'Half written','For me')", [member.accountId, randomUUID()]);
  await sql.query("UPDATE posts SET visibility='person' WHERE id=$1", [ownPost]);
  await sql.query('INSERT INTO post_shares(post_id,account_id) VALUES($1,$2)', [ownPost, friend.accountId]);
  const exported: any = await data.exportData(member);
  assert.deepEqual([exported.draft.caption, exported.draft.privateContext], ['Half written', 'For me']);
  assert.deepEqual(exported.sharedWith.map((one: any) => [one.kind, one.itemId, one.displayName]), [['post', ownPost, friend.displayName]]);
  assert.deepEqual(exported.membership, { subscription: null, invoices: [], extraSeats: [], pilotOffer: null });
  const theirs: any = await data.exportData(friend);
  assert.deepEqual([theirs.draft, theirs.sharedWith], [null, []]);
  await sql.query('DELETE FROM post_shares WHERE post_id=$1', [ownPost]);
  await sql.query("UPDATE posts SET visibility='public' WHERE id=$1", [ownPost]);
  await sql.query('DELETE FROM post_drafts WHERE account_id=$1', [member.accountId]);
});

test('deleting waits 30 days, can be cancelled, then removes the member and nothing else (M-063)', async () => {
  await assert.rejects(data.requestDeletion(member, { confirm: 'delete' }), /Type DELETE/);
  await assert.rejects(data.requestDeletion(org, { confirm: 'DELETE' }), /Only an owner/);
  const asked: any = await data.requestDeletion(member, { confirm: 'DELETE' });
  assert.equal(Math.round((Date.parse(asked.deletion.dueAt) - Date.parse(asked.deletion.requestedAt)) / 86400000), 30);
  assert.equal((await data.requestDeletion(member, { confirm: 'DELETE' }) as any).deletion.dueAt, asked.deletion.dueAt);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM notifications WHERE account_id=$1 AND kind='account'", [member.accountId])).rows[0].n, 1);
  await data.cancelDeletion(member);
  assert.equal(await data.deletion(member), null);
  await assert.rejects(data.cancelDeletion(member), /no deletion/);
  await data.requestDeletion(member, { confirm: 'DELETE' });

  // Nothing happens before the 30 days pass.
  assert.deepEqual(await purgeDueAccounts(database as any), []);
  // They and a friend hold seats in an organisation (M-146).
  for (const person of [member, friend]) await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'viewer')", [person.identityId, org.accountId]);
  for (const person of [member, friend]) {
    await sql.query("INSERT INTO push_subscriptions(id,account_id,identity_id,endpoint,p256dh,auth) VALUES(gen_random_uuid(),$1,$2,$3,repeat('a',87),repeat('b',22))", [org.accountId, person.identityId, 'https://push.test/' + person.identityId]);
  }
  assert.equal((await sql.query("SELECT status FROM posts WHERE id=$1", [ownPost])).rows[0].status, 'published');
  await sql.query("UPDATE account_deletions SET requested_at=requested_at-interval '31 days',due_at=due_at-interval '31 days' WHERE account_id=$1 AND completed_at IS NULL AND cancelled_at IS NULL", [member.accountId]);
  // M-238: the age answer goes with the account, and nobody else's does.
  await sql.query('UPDATE identities SET age_confirmed_at=now()');
  const done = await purgeDueAccounts(database as any);
  assert.deepEqual((await sql.query('SELECT identity_id FROM account_memberships WHERE account_id=$1', [org.accountId])).rows, [{ identity_id: friend.identityId }]);
  assert.deepEqual((await sql.query('SELECT identity_id FROM push_subscriptions WHERE account_id=$1', [org.accountId])).rows, [{ identity_id: friend.identityId }]);
  assert.deepEqual(done.map((d) => d.accountId), [member.accountId]);
  const answered = async (id: string) => (await sql.query('SELECT age_confirmed_at IS NOT NULL AS yes FROM identities WHERE id=$1', [id])).rows[0].yes;
  assert.deepEqual([await answered(member.identityId), await answered(friend.identityId)], [false, true]);
  assert.deepEqual(done[0].keys.map((k) => k.Key).sort(), ['original/' + ownAsset, 'upload/' + ownAsset]);
  assert.deepEqual((await sql.query('SELECT display_name,handle,bio FROM accounts WHERE id=$1', [member.accountId])).rows[0], { display_name: DELETED_NAME, handle: null, bio: '' });
  // M-109: the freed handle is held 30 days for the person who left.
  const hold: any = (await sql.query("SELECT account_id,identity_id,reason,held_until>now()+interval '29 days' AS long FROM handle_holds WHERE handle='leaving_member'")).rows[0];
  assert.deepEqual([hold.account_id, hold.identity_id, hold.reason, hold.long], [member.accountId, member.identityId, 'deleted', true]);
  assert.deepEqual((await sql.query('SELECT status,private_context,caption FROM posts WHERE id=$1', [ownPost])).rows[0], { status: 'deleted', private_context: '', caption: '' });
  assert.equal((await sql.query('SELECT status FROM media_assets WHERE id=$1', [ownAsset])).rows[0].status, 'deleted');
  const count = async (q: string) => (await sql.query(q, [member.accountId])).rows[0].n;
  assert.equal(await count("SELECT count(*)::int AS n FROM post_comments WHERE account_id=$1 AND status<>'deleted'"), 0);
  assert.equal(await count('SELECT count(*)::int AS n FROM account_follows WHERE follower_account_id=$1 OR followee_account_id=$1'), 0);
  assert.equal(await count('SELECT count(*)::int AS n FROM post_saves WHERE account_id=$1'), 0);
  assert.equal(await count('SELECT count(*)::int AS n FROM collections WHERE account_id=$1 AND deleted_at IS NULL'), 0);
  // The other member, their post and the audit trail stay; a second run does nothing.
  assert.equal((await sql.query('SELECT display_name FROM accounts WHERE id=$1', [friend.accountId])).rows[0].display_name, friend.displayName);
  assert.equal((await sql.query('SELECT status FROM posts WHERE id=$1', [friendPost])).rows[0].status, 'published');
  assert.equal(await count("SELECT count(*)::int AS n FROM audit_events WHERE account_id=$1 AND action='account.deleted_after_grace'"), 1);
  assert.deepEqual(await purgeDueAccounts(database as any), []);
});

test('the purge ends the deleted account\'s Matlao sessions only', async () => {
  const leaving = actor('Free', 'Session member'), staying = actor('Free', 'Session friend');
  for (const person of [leaving, staying]) {
    await sql.query('INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,$2,$3,$4)', [person.accountId, person.kind, person.displayName, person.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://data.example.test', person.identityId, person.accountId, person.displayName]);
  }
  const columns = (await sql.query("SELECT column_name,is_nullable,column_default,data_type FROM information_schema.columns WHERE table_name='auth_sessions'")).rows as any[];
  const session = async (person: typeof leaving) => {
    const values: Record<string, unknown> = { id: randomUUID(), token_hash: randomUUID(), identity_id: person.identityId, active_account_id: person.accountId, issuer: 'https://data.example.test', client_id: 'matlao', subject: person.identityId, provider_sid: randomUUID() };
    for (const c of columns) if (!(c.column_name in values) && c.is_nullable === 'NO' && c.column_default === null)
      values[c.column_name] = c.data_type.includes('timestamp') ? new Date(Date.now() + 3600e3) : c.data_type === 'uuid' ? randomUUID() : c.data_type.includes('int') ? 1 : c.data_type === 'boolean' ? false : 'fixture';
    const keys = Object.keys(values);
    await sql.query(`INSERT INTO auth_sessions(${keys.join(',')}) VALUES(${keys.map((_, i) => '$' + (i + 1)).join(',')})`, keys.map((k) => values[k]));
    return values.id as string;
  };
  const gone = await session(leaving), kept = await session(staying), acting = await session(leaving), theirs = await session(staying);
  await sql.query('UPDATE auth_sessions SET active_account_id=$1 WHERE id=ANY($2::uuid[])', [org.accountId, [acting, theirs]]);
  await data.requestDeletion(leaving, { confirm: 'DELETE' });
  await sql.query("UPDATE account_deletions SET requested_at=requested_at-interval '31 days',due_at=due_at-interval '31 days' WHERE account_id=$1", [leaving.accountId]);
  await purgeDueAccounts(database as any);
  const revoked = async (id: string) => (await sql.query('SELECT revoked_at FROM auth_sessions WHERE id=$1', [id])).rows[0].revoked_at;
  assert.ok(await revoked(gone));
  assert.equal(await revoked(kept), null);
  // Also the one that was acting for an organisation, but not a colleague's.
  assert.ok(await revoked(acting));
  assert.equal(await revoked(theirs), null);
});

// M-079: shop orders, the bag and Promote campaigns in the download and in the purge.
test('the download includes shop orders and paid campaigns; the purge keeps money records and stops campaigns', async () => {
  const buyer = actor('Free', 'Shop and promote member'), other = actor('Free', 'Other promoter');
  for (const person of [buyer, other]) {
    await sql.query('INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,$2,$3,$4)', [person.accountId, person.kind, person.displayName, person.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://data.example.test', person.identityId, person.accountId, person.displayName]);
  }
  const post = async (owner: typeof buyer) => {
    const collection = randomUUID(), id = randomUUID();
    await sql.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [collection, owner.accountId, 'Shop ' + id.slice(0, 6)]);
    await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,status,published_at)
      VALUES($1,$2,$3,'f',$4,$5,'Promoted caption','published',now())`, [id, owner.accountId, randomUUID(), collection, placeId]);
    return id;
  };
  const buyerPost = await post(buyer), otherPost = await post(other);
  await sql.query("UPDATE accounts SET allow_promotion=true WHERE id=$1", [buyer.accountId]);
  await sql.query("INSERT INTO shop_bag_items(account_id,product_id,quantity) VALUES($1,'sample-comb',2),($1,'woo-10-11',1)", [buyer.accountId]);
  const order = async (stage: string, method: string, area: string, paid: boolean) => {
    const id = randomUUID();
    await sql.query(`INSERT INTO shop_orders(id,account_id,stage,method,country,area,lines,goods_total,currency,goods_woo_order_id,goods_payment_url,goods_paid_at)
      VALUES($1,$2,$3,$4,'GH',$5,$6::jsonb,25.5,'GHS',$7,$8,$9)`,
      [id, buyer.accountId, stage, method, area, JSON.stringify([{ productId: 'sample-comb', title: 'Comb', unitPrice: 12.75, quantity: 2 }]),
        Math.floor(Math.random() * 1e9), 'https://shop.example.test/checkout/order-pay/1?key=wc_order_SECRET', paid ? new Date() : null]);
    return id;
  };
  const unpaid = await order('awaiting-payment', 'delivery', '12 Secret Street, Osu', false);
  const open = await order('ready-to-dispatch', 'delivery', '14 Open Road, Osu', true);
  const done = await order('collected', 'delivery', '16 Done Lane, Osu', true);
  // M-151: a MoMo payment already sent for checking is not cancelled by the deletion.
  const checked = await order('awaiting-payment', 'pickup', 'The desk', false);
  await sql.query("UPDATE shop_orders SET payment_method='momo',momo_submitted_at=now() WHERE id=$1", [checked]);
  const forStudio = await order('ready-to-dispatch', 'delivery', '18 Studio Road, Osu', true);
  await sql.query('UPDATE shop_orders SET account_id=$2 WHERE id=$1', [forStudio, org.accountId]);
  await sql.query('INSERT INTO shop_order_emails(order_id,identity_id) SELECT unnest($1::uuid[]),id FROM identities WHERE account_id=(SELECT account_id FROM shop_orders WHERE id=$2)', [[unpaid, open], open]);
  // One that this member placed for an organisation: the order is the organisation's, the email was theirs.
  await sql.query('INSERT INTO shop_order_emails(order_id,identity_id) SELECT $1,id FROM identities WHERE account_id=$2', [forStudio, buyer.accountId]);
  await sql.query("UPDATE shop_orders SET contact_phone='+233241234567',delivery_address='16 Done Lane' WHERE id=ANY($1::uuid[])", [[unpaid, open, done]]);
  await sql.query("UPDATE shop_orders SET delivery_option='delivery-next-day',goods_paid_at='2026-12-28T10:00:00Z',delivery_terms=$2::jsonb WHERE id=$1", [open, JSON.stringify({ orderBy: '17:00', freeBefore: null, countedFrom: 'payment', closedWeekdays: [0], closed: [], open: [], timezone: 'Africa/Accra' })]);
  const campaign = async (payer: typeof buyer, postId: string, creator: typeof buyer, status: string, paid: boolean, extra: Record<string, unknown> = {}) => {
    const id = randomUUID();
    const values: Record<string, unknown> = {
      id, payer_account_id: payer.accountId, payer_identity_id: payer.identityId, post_id: postId, creator_account_id: creator.accountId, country: 'GH', currency: 'GHS',
      budget_minor: 1500, base_micros: 15000, click_multiplier: 4, enquiry_multiplier: 6, guaranteed_impressions: 25, delivery_days: 7, attribution_hours: 24,
      status, simulated: true, paid_at: paid ? new Date() : null, payment_url: 'https://shop.example.test/pay?key=wc_order_SECRET',
      starts_at: status === 'active' ? new Date(Date.now() - 86400e3) : null, ends_at: status === 'active' ? new Date(Date.now() + 6 * 86400e3) : null, ...extra,
    };
    const keys = Object.keys(values);
    await sql.query(`INSERT INTO promotion_campaigns(${keys.join(',')}) VALUES(${keys.map((_, i) => '$' + (i + 1)).join(',')})`, keys.map((k) => values[k]));
    return id;
  };
  const running = await campaign(buyer, otherPost, other, 'active', true);
  const reviewing = await campaign(buyer, buyerPost, buyer, 'in_review', true);
  const unpaidCampaign = await campaign(buyer, buyerPost, buyer, 'awaiting_payment', false);
  const othersOnBuyer = await campaign(other, buyerPost, buyer, 'active', true);
  const finished = await campaign(buyer, otherPost, other, 'settled', true, { settled_at: new Date(), refund_minor: 300, refund_reason: 'unspent', refund_status: 'simulated', refunded_at: new Date(), delivered_impressions: 1 });
  // One impression with a click on the running campaign, seen by the other member; one seen by the buyer.
  const impression = randomUUID(), seenByBuyer = randomUUID();
  await sql.query("INSERT INTO promotion_impressions(id,campaign_id,viewer_key,viewer_account_id,day,window_ends_at) VALUES($1,$2,'k1',$3,current_date,now()+interval '1 day')", [impression, running, other.accountId]);
  await sql.query("INSERT INTO promotion_impressions(id,campaign_id,viewer_key,viewer_account_id,day,window_ends_at) VALUES($1,$2,'k2',$3,current_date,now()+interval '1 day')", [seenByBuyer, othersOnBuyer, buyer.accountId]);
  await sql.query("INSERT INTO promotion_ledger(id,campaign_id,impression_id,kind,amount_micros,idempotency_key) VALUES($1,$2,$3,'impression',15000,$4),($5,$2,$3,'click',45000,$6)",
    [randomUUID(), running, impression, 'i-' + impression, randomUUID(), 'c-' + impression]);

  const exported: any = await data.exportData(buyer);
  assert.equal(exported.note, EXPORT_NOTE);
  assert.match(exported.note, /shop orders and the Promote campaigns/);
  assert.match(exported.note, /not part of this download/);
  assert.deepEqual(exported.shopOrders.map((o: any) => o.id).sort(), [unpaid, open, done, checked].sort());
  const shown = exported.shopOrders.find((o: any) => o.id === open);
  assert.equal(shown.goodsTotal, 25.5);
  assert.equal(shown.stage, 'ready-to-dispatch');
  assert.equal(shown.lines[0].quantity, 2);
  assert.ok(shown.goodsPaidAt && shown.createdAt);
  assert.equal(shown.promisedDay, '2026-12-29'); assert.ok(!('delivery_terms' in shown));
  assert.equal(exported.shopOrders.find((o: any) => o.id === unpaid).promisedDay, null);
  const run = exported.promotionCampaigns.find((c: any) => c.id === running);
  assert.deepEqual([run.postId, run.ownPost, run.status, run.country, run.budgetMinor, run.impressions, run.clicks, run.spentMicros], [otherPost, false, 'active', 'GH', 1500, 1, 1, 60000]);
  const settledView = exported.promotionCampaigns.find((c: any) => c.id === finished);
  assert.deepEqual([settledView.refundMinor, settledView.refundStatus, settledView.refundReason], [300, 'simulated', 'unspent']);
  assert.equal(exported.promotionCampaigns.some((c: any) => c.id === othersOnBuyer), false, 'only campaigns the member paid for');
  const text = JSON.stringify(exported);
  assert.equal(/wc_order_SECRET|order-pay|payment_?url/i.test(text), false, 'no WooCommerce payment links or order keys');
  assert.equal(text.includes(other.identityId), false);

  await data.requestDeletion(buyer, { confirm: 'DELETE' });
  await sql.query("UPDATE account_deletions SET requested_at=requested_at-interval '31 days',due_at=due_at-interval '31 days' WHERE account_id=$1", [buyer.accountId]);
  const purged = await purgeDueAccounts(database as any);
  assert.deepEqual(purged.map((d) => d.accountId), [buyer.accountId]);

  const one = async (q: string, params: unknown[]) => (await sql.query(q, params)).rows[0] as any;
  assert.equal((await one('SELECT count(*)::int AS n FROM shop_bag_items WHERE account_id=$1', [buyer.accountId])).n, 0);
  assert.deepEqual(await one('SELECT stage FROM shop_orders WHERE id=$1', [unpaid]), { stage: 'cancelled' });
  assert.equal((await sql.query('SELECT 1 FROM shop_order_emails')).rows.length, 0, 'no email to somebody who left (M-224)');
  assert.equal((await one('SELECT stage FROM shop_orders WHERE id=$1', [forStudio])).stage, 'ready-to-dispatch', 'the organisation keeps its order');
  assert.deepEqual(await one('SELECT stage FROM shop_orders WHERE id=$1', [checked]), { stage: 'awaiting-payment' });
  assert.deepEqual(await one('SELECT stage,area,goods_total::float8 AS total FROM shop_orders WHERE id=$1', [open]), { stage: 'ready-to-dispatch', area: '14 Open Road, Osu', total: 25.5 }, 'a paid order stays for fulfilment');
  assert.deepEqual(await one('SELECT stage,area,goods_total::float8 AS total FROM shop_orders WHERE id=$1', [done]), { stage: 'collected', area: '', total: 25.5 }, 'finished: money kept, area cleared');
  // M-143: the courier's phone and address go with the area; an order still being fulfilled keeps them.
  assert.deepEqual((await sql.query('SELECT stage,contact_phone AS phone,delivery_address AS address FROM shop_orders WHERE id=ANY($1::uuid[]) ORDER BY stage', [[unpaid, open, done]])).rows,
    [{ stage: 'cancelled', phone: null, address: null }, { stage: 'collected', phone: null, address: null }, { stage: 'ready-to-dispatch', phone: '+233241234567', address: '16 Done Lane' }]);
  assert.deepEqual(await one('SELECT allow_promotion FROM accounts WHERE id=$1', [buyer.accountId]), { allow_promotion: false });
  const status = async (id: string) => one('SELECT status,refund_status,refund_minor::int AS refund FROM promotion_campaigns WHERE id=$1', [id]);
  assert.deepEqual(await status(running), { status: 'ended', refund_status: 'none', refund: null });
  assert.deepEqual(await status(reviewing), { status: 'declined', refund_status: 'none', refund: null }, 'the deleted account is not refunded (M-100)');
  assert.deepEqual(await status(unpaidCampaign), { status: 'cancelled', refund_status: 'none', refund: null });
  assert.deepEqual(await status(othersOnBuyer), { status: 'ended', refund_status: 'none', refund: null }, "a campaign on the deleted creator's post stops");
  assert.deepEqual(await status(finished), { status: 'settled', refund_status: 'simulated', refund: 300 }, 'settled campaigns are untouched');
  assert.equal((await one('SELECT count(*)::int AS n FROM promotion_ledger WHERE campaign_id=$1', [running])).n, 2, 'the ledger is kept');
  assert.equal((await one('SELECT viewer_account_id FROM promotion_impressions WHERE id=$1', [seenByBuyer])).viewer_account_id, null);
  assert.equal((await one('SELECT viewer_account_id FROM promotion_impressions WHERE id=$1', [impression])).viewer_account_id, other.accountId);
  assert.equal((await one("SELECT count(*)::int AS n FROM notifications WHERE account_id=$1 AND event_key=$2", [other.accountId, 'promotion:creator-deleted:' + othersOnBuyer])).n, 1);
  assert.equal((await one("SELECT count(*)::int AS n FROM audit_events WHERE action='promotion.stopped_account_deleted' AND resource_id IN ($1,$2,$3,$4)", [running, reviewing, unpaidCampaign, othersOnBuyer])).n, 4);
  assert.equal((await one("SELECT count(*)::int AS n FROM promotion_campaigns c WHERE c.status='active' AND (c.payer_account_id=$1 OR c.creator_account_id=$1)", [buyer.accountId])).n, 0);

  // The ended campaigns settle under the normal rules once the attribution window has closed.
  const later = new PromotionService(database as any, null, null, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.matlao.com' }, now: () => Date.now() + 25 * 3600e3 });
  await later.tick();
  assert.deepEqual(await status(running), { status: 'settled', refund_status: 'none', refund: 0 }, 'settled with what it delivered; no refund (M-099)');
  assert.equal((await status(othersOnBuyer)).status, 'settled');
});

test('wallet money blocks deletion; owners deactivate and reactivate; staff deactivate for breaking rules (M-100)', async () => {
  const { UsersService } = await import('../dist/admin/users.service.js');
  const users = new UsersService(database as any);
  const keeper = actor('Free', 'Wallet keeper');
  const staffer = actor('Free', 'Moderator');
  for (const person of [keeper, staffer]) {
    await sql.query('INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,$2,$3,$4)', [person.accountId, 'personal', person.displayName, person.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://data.example.test', person.identityId, person.accountId, person.displayName]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [person.identityId, person.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [staffer.identityId]);
  const collection = randomUUID(), asset = randomUUID(), postId = randomUUID(), privatePost = randomUUID();
  await sql.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [collection, keeper.accountId, 'Keeper collection']);
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,'audio','ready','k.m4a',$3,$4,'audio/mp4',500,61,now()+interval '1 hour')`, [asset, keeper.accountId, 'original/' + asset, 'upload/' + asset]);
  for (const [id, visibility] of [[postId, 'public'], [privatePost, 'private']]) {
    await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status,published_at,visibility)
      VALUES($1,$2,$3,'f',$4,$5,'Keeper caption','',$6,'published',now(),$7)`, [id, keeper.accountId, randomUUID(), collection, placeId, asset, visibility]);
  }
  await sql.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id) VALUES($1,$2,'top_up',2500,'GHS','wallet_topup',$3)", [randomUUID(), keeper.accountId, randomUUID()]);

  await assert.rejects(data.requestDeletion(keeper, { confirm: 'DELETE' }), /wallet holds GHS 25.00, so this account can’t be deleted/);
  const state: any = await data.accountState(keeper);
  assert.deepEqual([state.wallet.balanceMinor, state.deactivatedAt], [2500, null]);

  // Owner deactivation: profile and public posts hidden; the notice says the owner chose it.
  const off: any = await data.deactivate(keeper);
  assert.ok(off.deactivatedAt);
  assert.equal(off.deactivatedBy, 'owner');
  assert.deepEqual((await sql.query('SELECT visibility FROM posts WHERE id=$1', [postId])).rows[0].visibility, 'private');
  const seen: any = await content.publicProfile(keeper.accountId, friend.accountId);
  assert.deepEqual([seen.deactivated.by, seen.account.displayName, seen.posts.length], ['owner', 'Deactivated account', 0]);
  assert.match(seen.deactivated.message, /by its owner/);
  assert.equal((await content.publicProfile(keeper.accountId, keeper.accountId) as any).deactivated, undefined, 'the owner still sees their own profile');
  await data.reactivate(keeper);
  assert.deepEqual((await sql.query('SELECT id,visibility FROM posts WHERE account_id=$1 ORDER BY visibility', [keeper.accountId])).rows.map((r: any) => [r.id, r.visibility]),
    [[privatePost, 'private'], [postId, 'public']], 'only the posts deactivation hid come back');

  // Staff deactivation: a different notice, and the owner cannot undo it.
  await assert.rejects(users.setDeactivation(friend as any, keeper.accountId, { deactivate: true, reason: 'Spam' }), /moderation role/);
  await users.setDeactivation(staffer as any, keeper.accountId, { deactivate: true, reason: 'Repeated spam' });
  const flagged: any = await content.publicProfile(keeper.accountId, friend.accountId);
  assert.equal(flagged.deactivated.by, 'moderation');
  assert.match(flagged.deactivated.message, /breaking the community rules\. It may be restored/);
  await assert.rejects(data.reactivate(keeper), /Contact support to ask for a review/);
  assert.equal((await data.accountState(keeper) as any).deactivationReason, 'Repeated spam');
  await users.setDeactivation(staffer as any, keeper.accountId, { deactivate: false, reason: 'Appeal upheld' });
  assert.equal((await data.accountState(keeper) as any).deactivatedAt, null);
  assert.equal((await sql.query('SELECT visibility FROM posts WHERE id=$1', [postId])).rows[0].visibility, 'public');

  // Suspended in AccessLobby (M-149): hidden without a reason; staff can neither lift it nor lose their own decision to it.
  const { holdSuspended, liftSuspension } = await import('../dist/auth/suspension.js');
  const promoted = async () => (await sql.query('SELECT allow_promotion FROM accounts WHERE id=$1', [keeper.accountId])).rows[0];
  await sql.query('UPDATE accounts SET allow_promotion=true WHERE id=$1', [keeper.accountId]);
  const product = randomUUID();
  await sql.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,price_minor,price_currency)
    VALUES($1,$2,$3,'x','product','Comb','A comb.',$4,4000,'GHS')`, [product, keeper.accountId, randomUUID(), placeId]);
  assert.equal((await content.getOffering(product, friend.accountId) as any).offering.name, 'Comb');
  const { PUBLIC_REF_SQL } = await import('../dist/media.js');
  const { ContentReviewService } = await import('../dist/content/content.reviews.js');
  const { BookingService } = await import('../dist/bookings/booking.service.js');
  const reviews = new ContentReviewService(database as any), bookings = new (BookingService as any)(database), productPhoto = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at)
    VALUES($1,$2,'image','ready','p.jpg','p','p','image/jpeg',10,now())`, [productPhoto, keeper.accountId]);
  await sql.query("INSERT INTO offering_media(offering_id,asset_id,kind,position) VALUES($1,$2,'image',0)", [product, productPhoto]);
  await sql.query("INSERT INTO booking_payouts(account_id,business_name,settlement_kind,bank_code,bank_name,account_last4,subaccount_code,mode,link_key) VALUES($1,'Keeper','mobile_money','MTN','MTN','0001','ACCT_held','simulate','held-booking-link-key-0001')", [keeper.accountId]);
  await sql.query("UPDATE posts SET visibility='link',link_token='held-link-key-held-link-key-held-link-key-000' WHERE id=$1", [privatePost]);
  const photo = async () => (await sql.query(PUBLIC_REF_SQL, [productPhoto, friend.accountId, keeper.accountId, null])).rows[0].allowed;
  assert.equal(await photo(), true);
  assert.ok(await bookings.sellerLink(keeper.accountId, 'held-booking-link-key-0001'));
  await content.publicCollection(collection, {}, friend.accountId);
  const hold = () => database.transaction((client: any) => holdSuspended(client, 'https://data.example.test', keeper.identityId, new Date(Date.now() - 1000)));
  await hold();
  assert.equal(await photo(), false);
  await assert.rejects(bookings.sellerLink(keeper.accountId, 'held-booking-link-key-0001'), /not valid/);
  await assert.rejects(content.getPost(privatePost, friend.accountId, 'held-link-key-held-link-key-held-link-key-000'), /not found|unavailable/i);
  await assert.rejects(content.publicCollection(collection, {}, friend.accountId), /not found/i);
  await assert.rejects(reviews.offeringReviews(product, friend.accountId), /not found/i);
  await assert.rejects(reviews.sellerReviews(keeper.accountId, friend.accountId), /not found/i);
  await assert.rejects(content.getOffering(product, friend.accountId), /not found/i);
  assert.equal((await content.listOfferings(keeper.accountId, friend.accountId)).items.length, 0);
  assert.equal((await content.listOfferings(keeper.accountId, keeper.accountId)).items.length, 1, 'the owner still has it');
  const away: any = await content.publicProfile(keeper.accountId, friend.accountId);
  assert.deepEqual([away.deactivated.by, away.account.displayName, away.posts.length], ['unavailable', 'Account unavailable', 0]);
  assert.doesNotMatch(JSON.stringify(away), /suspend|accesslobby/i);
  await assert.rejects(users.setDeactivation(staffer as any, keeper.accountId, { deactivate: false, reason: 'Try' }), /AccessLobby suspended/);
  await users.setDeactivation(staffer as any, keeper.accountId, { deactivate: true, reason: 'Spam too' });
  assert.equal((await content.publicProfile(keeper.accountId, friend.accountId) as any).deactivated.by, 'moderation');
  assert.equal((await users.setDeactivation(staffer as any, keeper.accountId, { deactivate: false, reason: 'Appeal upheld' }) as any).account.deactivated, 'accesslobby');
  assert.equal((await content.publicProfile(keeper.accountId, friend.accountId) as any).deactivated.by, 'unavailable');
  await sql.query('UPDATE accounts SET allow_promotion=true WHERE id=$1', [keeper.accountId]);
  assert.equal(await database.transaction((client: any) => liftSuspension(client, keeper.accountId, new Date())), true);
  assert.deepEqual((await sql.query('SELECT id,visibility FROM posts WHERE account_id=$1 ORDER BY visibility', [keeper.accountId])).rows.map((row: any) => [row.id, row.visibility]),
    [[privatePost, 'link'], [postId, 'public']], 'only the posts the hold hid come back');
  assert.equal(await photo(), true);
  assert.equal((await content.getPost(privatePost, friend.accountId, 'held-link-key-held-link-key-held-link-key-000') as any).post.id, privatePost, 'a link-only post opens again as it was');
  // A hold flag left behind by the earlier release does not stop the next suspension from hiding.
  await sql.query('UPDATE accounts SET accesslobby_suspended_at=now() WHERE id=$1', [keeper.accountId]);
  await hold();
  assert.equal((await content.publicProfile(keeper.accountId, friend.accountId) as any).deactivated.by, 'unavailable');
  await database.transaction((client: any) => liftSuspension(client, keeper.accountId, new Date(Date.now() + 5000)));
  assert.deepEqual(await promoted(), { allow_promotion: true }, 'the hold leaves the promotion choice alone');

  // Money that arrives after a deletion request turns the purge into a deactivation.
  await sql.query("DELETE FROM wallet_entries WHERE account_id=$1", [keeper.accountId]);
  await data.requestDeletion(keeper, { confirm: 'DELETE' });
  await sql.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id) VALUES($1,$2,'campaign_credit',900,'GHS','promotion_campaign',$3)", [randomUUID(), keeper.accountId, randomUUID()]);
  await sql.query("UPDATE account_deletions SET requested_at=requested_at-interval '31 days',due_at=due_at-interval '31 days' WHERE account_id=$1 AND completed_at IS NULL AND cancelled_at IS NULL", [keeper.accountId]);
  await hold();
  const purged = await purgeDueAccounts(database as any);
  assert.ok(!purged.some((d) => d.accountId === keeper.accountId));
  await database.transaction((client: any) => liftSuspension(client, keeper.accountId, new Date()));
  const after: any = await data.accountState(keeper);
  assert.deepEqual([after.deletion, after.deactivatedBy, (await sql.query('SELECT status FROM posts WHERE id=$1', [postId])).rows[0].status], [null, 'owner', 'published']);
});

// EA-054: bookings, payout details, Ads and Data & Intelligence in the download and the purge.
test('the download includes bookings, payout, Ads and intelligence; the purge cancels open bookings, tells the other side and keeps only money records', async () => {
  const leaver = actor('Free', 'Leaving seller'), partner = actor('Free', 'Booking partner');
  for (const person of [leaver, partner]) {
    await sql.query('INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,$2,$3,$4)', [person.accountId, person.kind, person.displayName, person.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://data.example.test', person.identityId, person.accountId, person.displayName]);
  }
  const service = async (owner: typeof leaver) => {
    const id = randomUUID();
    await sql.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,price_minor,price_currency)
      VALUES($1,$2,$3,'x','service','Braids','A service.',$4,40000,'GHS')`, [id, owner.accountId, randomUUID(), placeId]);
    return id;
  };
  const leaverService = await service(leaver), partnerService = await service(partner);
  await sql.query("INSERT INTO offering_booking_fees(offering_id,enabled,salon_fee_bps,currency) VALUES($1,true,1000,'GHS')", [leaverService]);
  const booking = async (seller: typeof leaver, clientAccount: typeof leaver, offering: string, status: string, paid: boolean, note = '') => {
    const id = randomUUID();
    await sql.query(`INSERT INTO bookings(id,client_account_id,seller_account_id,offering_id,client_request_id,offering_snapshot,mode,starts_at,note,status,currency,fee_minor,basis_minor,
        fee_reason,new_client,paystack_reference,paid_at,payment_expires_at)
      VALUES($1,$2,$3,$4,$5,'{"name":"Braids"}'::jsonb,'salon',now()+interval '3 days',$6,$7,'GHS',4000,40000,'intro_free',true,$8,$9,now()+interval '30 minutes')`,
      [id, clientAccount.accountId, seller.accountId, offering, randomUUID(), note, status, `mtl-book-${id}`, paid ? new Date().toISOString() : null]);
    return id;
  };
  const sellerOpen = await booking(leaver, partner, leaverService, 'requested', true, 'Ring twice');
  const sellerUnpaid = await booking(leaver, partner, leaverService, 'awaiting_payment', false);
  const clientOpen = await booking(partner, leaver, partnerService, 'confirmed', true, 'Gate code 1234');
  const clientDone = await booking(partner, leaver, partnerService, 'completed', true, 'Allergic to latex');
  await sql.query(`INSERT INTO booking_payouts(account_id,business_name,settlement_kind,bank_code,bank_name,account_last4,subaccount_code,mode,link_key)
    VALUES($1,'Leaving Seller Ltd','mobile_money','MTN','MTN','4567','ACCT_leaver','test',$2)`, [leaver.accountId, 'k'.repeat(24)]);
  await sql.query("INSERT INTO booking_seller_ledger(id,seller_account_id,booking_id,kind,amount_minor,note) VALUES($1,$2,$3,'shortfall',700,'Matlao fee not covered')", [randomUUID(), leaver.accountId, sellerOpen]);
  const spot = (await sql.query('SELECT key FROM ad_spots ORDER BY key LIMIT 1')).rows[0].key;
  const sponsorship = async (status: string) => {
    const id = randomUUID();
    await sql.query(`INSERT INTO ad_sponsorships(id,spot_key,payer_account_id,payer_identity_id,sponsor_name,headline,country,days,mode,pricing,rate_micros,forecast_views,price_minor,currency,status,paid_at)
      VALUES($1,$2,$3,$4,'Leaving Seller Ltd','Fresh braids every day','GH',ARRAY[current_date + 2]::date[],'co','guaranteed',25000,1000,2500,'GHS',$5,now())`, [id, spot, leaver.accountId, leaver.identityId, status]);
    return id;
  };
  const adDraft = await sponsorship('draft'), adActive = await sponsorship('active'), adReview = await sponsorship('in_review');
  await sql.query("INSERT INTO intel_subscriptions(account_id,plan,paid_through) VALUES($1,'reports',now()+interval '20 days')", [leaver.accountId]);
  const billTo = JSON.stringify({ name: 'L. Seller', organisation: 'Leaving Seller Ltd', address: 'Osu, Accra', taxId: 'C000', email: 'leaver@example.test' });
  const invoice = async (status: string) => {
    const id = randomUUID();
    await sql.query(`INSERT INTO intel_invoices(id,number,account_id,plan,months,amount,currency,period_start,period_end,status,bill_to,issuer,payment_url,paid_at)
      VALUES($1,$2,$3,'reports',1,100,'GHS',now(),now()+interval '30 days',$4,$5::jsonb,'{}'::jsonb,'https://checkout.paystack.com/i',$6)`,
      [id, 'MDI-TEST-' + id.slice(0, 6), leaver.accountId, status, billTo, status === 'paid' ? new Date().toISOString() : null]);
    return id;
  };
  const paidInvoice = await invoice('paid'), openInvoice = await invoice('awaiting_payment');

  const exported: any = await data.exportData(leaver);
  assert.match(EXPORT_NOTE, /bookings/);
  assert.deepEqual(exported.bookings.asClient.map((b: any) => b.note).sort(), ['Allergic to latex', 'Gate code 1234']);
  assert.deepEqual(exported.bookings.asSeller.map((b: any) => b.id), [sellerOpen]); // paid ones only
  assert.equal(exported.bookings.asSeller[0].note, undefined); // the client's note is the client's data
  assert.equal(exported.bookings.asSeller[0].clientAccountId, undefined);
  assert.equal(exported.bookings.payout.accountLast4, '4567');
  assert.equal(exported.bookings.payout.linkKey, undefined);
  assert.equal(exported.bookings.owedToMatlao[0].amountMinor, 700);
  assert.equal(exported.adSponsorships.length, 3);
  assert.equal(exported.intelligence.subscription.plan, 'reports');
  assert.equal(exported.intelligence.invoices.length, 2);
  assert.equal(exported.intelligence.invoices[0].paymentUrl, undefined);
  // No payment links in the export: no string in it is a URL on Paystack's checkout host.
  const hosts: string[] = [];
  JSON.stringify(exported, (_key, value) => {
    if (typeof value === 'string' && URL.canParse(value)) hosts.push(new URL(value).hostname);
    return value;
  });
  assert.deepEqual(hosts.filter(host => host === 'checkout.paystack.com'), []);

  await data.requestDeletion(leaver, { confirm: 'DELETE' });
  await sql.query("UPDATE account_deletions SET requested_at=requested_at-interval '31 days',due_at=due_at-interval '31 days' WHERE account_id=$1", [leaver.accountId]);
  await purgeDueAccounts(database as any);
  const b = async (id: string) => (await sql.query('SELECT status,refund_status,note,fee_minor FROM bookings WHERE id=$1', [id])).rows[0];
  // As seller: the paid open booking is cancelled and refunded in full by the worker; the client is told.
  assert.deepEqual({ ...(await b(sellerOpen)), fee_minor: Number((await b(sellerOpen)).fee_minor) }, { status: 'cancelled_by_seller', refund_status: 'due', note: 'Ring twice', fee_minor: 4000 });
  assert.equal((await b(sellerUnpaid)).status, 'expired');
  const toPartner = (await sql.query("SELECT title,body FROM notifications WHERE account_id=$1 AND kind='booking' ORDER BY created_at", [partner.accountId])).rows as any[];
  assert.ok(toPartner.some((n) => /closed their Matlao account.*will be refunded/.test(n.body)));
  assert.ok(toPartner.some((n) => /client deleted their Matlao account.*not refunded/.test(n.body)));
  // As client: the open booking is cancelled (fee kept, as any client cancellation); notes are gone; amounts stay.
  assert.deepEqual(await b(clientOpen), { status: 'cancelled_by_client', refund_status: 'none', note: '', fee_minor: (await b(clientOpen)).fee_minor });
  assert.equal((await b(clientDone)).note, '');
  assert.equal(Number((await b(clientDone)).fee_minor), 4000);
  // Payout details go; fees off; the seller's balance with Matlao stays for staff.
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM booking_payouts WHERE account_id=$1', [leaver.accountId])).rows[0].n, 0);
  assert.equal((await sql.query('SELECT enabled FROM offering_booking_fees WHERE offering_id=$1', [leaverService])).rows[0].enabled, false);
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM booking_seller_ledger WHERE seller_account_id=$1', [leaver.accountId])).rows[0].n, 1);
  // Ads: stopped, sponsor details cleared, price kept.
  // Nothing is credited to the deleted account: in review is declined with credit 0, booked is stopped (settled later with no credit).
  const ads = (await sql.query('SELECT id,status,sponsor_name,headline,price_minor,credited_minor FROM ad_sponsorships WHERE payer_account_id=$1', [leaver.accountId])).rows as any[];
  const adName = (id: string) => (id === adDraft ? 'draft' : id === adActive ? 'active' : id === adReview ? 'in_review' : '?');
  assert.deepEqual(ads.map((a) => [adName(a.id), a.status, a.sponsor_name, a.headline, Number(a.price_minor), a.credited_minor === null ? null : Number(a.credited_minor)]).sort(),
    [['active', 'suspended', DELETED_NAME, '', 2500, null], ['draft', 'cancelled', DELETED_NAME, '', 2500, null], ['in_review', 'declined', DELETED_NAME, '', 2500, 0]]);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM wallet_entries WHERE account_id=$1 AND reference_type='ad_sponsorship'", [leaver.accountId])).rows[0].n, 0);
  // Intelligence: the plan ends; the unpaid invoice is voided and blanked; the issued one keeps its buyer but not the email.
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM intel_subscriptions WHERE account_id=$1', [leaver.accountId])).rows[0].n, 0);
  const inv = async (id: string) => (await sql.query('SELECT status,bill_to,payment_url,amount FROM intel_invoices WHERE id=$1', [id])).rows[0] as any;
  const open = await inv(openInvoice), paid = await inv(paidInvoice);
  assert.equal(open.status, 'void');
  assert.equal(open.bill_to.name, '');
  assert.equal(open.payment_url, null);
  assert.deepEqual([paid.status, paid.bill_to.organisation, paid.bill_to.email, Number(paid.amount)], ['paid', 'Leaving Seller Ltd', '', 100]);
  const purgeAudit = (await sql.query("SELECT metadata FROM audit_events WHERE account_id=$1 AND action='account.deleted_after_grace'", [leaver.accountId])).rows[0] as any;
  assert.deepEqual(purgeAudit.metadata.bookings, { asClient: 1, asSeller: 1 });
});

test('a deactivated account cannot open its posts through a collection, and what it closes stays closed', async () => {
  const away = actor('Pro', 'Away');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Away','Pro')", [away.accountId]);
  await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://data.example.test',$2,$3,'Away')", [away.identityId, away.identityId, away.accountId]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [away.identityId, away.accountId]);
  const [closed, opens, follows] = [randomUUID(), randomUUID(), randomUUID()], [first, second] = [randomUUID(), randomUUID()], asset = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,'audio','ready','a.m4a',$3,$4,'audio/mp4',500,61,now())`, [asset, away.accountId, 'original/' + asset, 'upload/' + asset]);
  for (const id of [first, second]) await sql.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [id, away.accountId, 'Away ' + id]);
  for (const [id, collection] of [[closed, first], [opens, first], [follows, second]]) await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status,published_at)
    VALUES($1,$2,$3,'f',$4,$5,'c','',$6,'published',now())`, [id, away.accountId, randomUUID(), collection, placeId, asset]);
  await data.deactivate(away);
  for (const visibility of ['public', 'link']) await assert.rejects(content.setCollectionVisibility(away as any, first, { visibility, applyTo: 'everything' }), /deactivated/);
  await content.setPostVisibility(away as any, closed, { visibility: 'private' });
  await content.setCollectionVisibility(away as any, second, { visibility: 'private', applyTo: 'everything' });
  await data.reactivate(away);
  const seen = async (id: string) => (await sql.query('SELECT visibility FROM posts WHERE id=$1', [id])).rows[0].visibility;
  assert.deepEqual([await seen(closed), await seen(opens), await seen(follows)], ['private', 'public', 'private']);
});

test('an owner hides or closes the organisation\'s page, and the organisation can start again (M-244)', async () => {
  const people = Object.fromEntries(['Owner', 'Second', 'Helper'].map((name) => [name, actor('Free', 'Page ' + name)])) as Record<string, ReturnType<typeof actor>>;
  for (const person of Object.values(people)) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [person.accountId, person.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://data.example.test', person.identityId, person.accountId, person.displayName]);
  }
  const page = randomUUID(), organization = randomUUID(), post = randomUUID();
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,accesslobby_organization_id,handle) VALUES($1,'organization','Glow Salon','Free',$2,'glow_page')", [page, organization]);
  for (const [person, role] of [['Owner', 'owner'], ['Second', 'owner'], ['Helper', 'editor']]) await sql.query('INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,$3)', [people[person]!.identityId, page, role]);
  const as = (person: string) => ({ ...people[person]!, accountId: page });
  await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,status,visibility,published_at)
    SELECT $1,$2,$1::uuid::text,'f',collection_id,place_id,'Salon look','published','public',now() FROM posts WHERE id=$3`, [post, page, friendPost]);
  await sql.query('INSERT INTO account_follows(follower_account_id,followee_account_id) VALUES($1,$2)', [friend.accountId, page]);
  const now = async () => {
    const row: any = (await sql.query(`SELECT a.profile_status,p.visibility,p.status,(SELECT count(*)::int FROM account_follows WHERE followee_account_id=a.id) AS followers FROM accounts a JOIN posts p ON p.account_id=a.id WHERE a.id=$1`, [page])).rows[0];
    return [row.profile_status, row.visibility, row.status, row.followers];
  };
  const told = async (person: string) => (await sql.query("SELECT title FROM notifications WHERE account_id=$1 AND event_key LIKE 'organization-%' ORDER BY created_at,title", [people[person]!.accountId])).rows.map((row: any) => row.title);
  const shown = ['visible', 'public', 'published', 1], hidden = ['hidden', 'private', 'published', 1];

  // Only an owner decides.
  for (const attempt of [() => data.deactivate(as('Helper')), () => data.requestDeletion(as('Helper'), { confirm: 'DELETE' })]) await assert.rejects(attempt, /[Oo]nly (the account|an) owner/);

  // Hiding keeps everything, and showing brings back the same.
  await data.deactivate(as('Owner'));
  assert.deepEqual(await now(), hidden);
  await data.reactivate(as('Second'));
  assert.deepEqual(await now(), shown);

  // Closing hides it at once and tells the others; keeping it shows it again.
  await data.requestDeletion(as('Owner'), { confirm: 'DELETE' });
  assert.deepEqual(await now(), hidden);
  assert.deepEqual([await told('Owner'), await told('Second'), await told('Helper')], [[], ['Glow Salon’s page will be closed'], ['Glow Salon’s page will be closed']]);
  await assert.rejects(data.reactivate(as('Owner')), /Keep the page/);
  await assert.rejects(data.cancelDeletion(as('Helper')), /Only an owner/);
  await data.cancelDeletion(as('Second'));
  assert.deepEqual(await now(), shown);
  assert.deepEqual(await told('Owner'), ['Glow Salon’s page stays']);

  // A page that was hidden before stays hidden when it is kept.
  await data.deactivate(as('Owner'));
  await data.requestDeletion(as('Owner'), { confirm: 'DELETE' });
  await data.cancelDeletion(as('Owner'));
  assert.deepEqual(await now(), hidden);

  // Staff lift a decision of their own meanwhile: the page stays hidden while it is being closed, and shows when it is kept.
  await data.reactivate(as('Owner'));
  await data.requestDeletion(as('Owner'), { confirm: 'DELETE' });
  await sql.query("UPDATE accounts SET deactivated_by='moderation',deactivated_at=now()+interval '1 second',deactivation_reason='Spam' WHERE id=$1", [page]);
  assert.equal(await restoreAccount(database as any, page), 0);
  assert.deepEqual(await now(), hidden);
  await data.cancelDeletion(as('Owner'));
  assert.deepEqual(await now(), shown);

  await data.requestDeletion(as('Owner'), { confirm: 'DELETE' });
  await sql.query("UPDATE account_deletions SET requested_at=requested_at-interval '31 days',due_at=due_at-interval '31 days' WHERE account_id=$1 AND completed_at IS NULL AND cancelled_at IS NULL", [page]);
  // One visit took place and nobody marked it complete; one is still ahead.
  const visits = { past: randomUUID(), ahead: randomUUID() };
  const offering = randomUUID();
  await sql.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,price_minor,price_currency)
    VALUES($1,$2,$3,'x','service','Braids','A service.',$4,40000,'GHS')`, [offering, page, randomUUID(), placeId]);
  for (const [id, days] of [[visits.past, -20], [visits.ahead, 20]] as const) await sql.query(`INSERT INTO bookings(id,client_account_id,seller_account_id,offering_id,client_request_id,offering_snapshot,mode,starts_at,status,currency,fee_minor,basis_minor,
      fee_reason,new_client,paystack_reference,paid_at,payment_expires_at)
    VALUES($1,$2,$3,$4,$5,'{"name":"Braids"}'::jsonb,'salon',now()+$6::int*interval '1 day','confirmed','GHS',4000,40000,'intro_free',true,$7,now(),now())`, [id, friend.accountId, page, offering, randomUUID(), days, `mtl-book-${id}`]);
  assert.deepEqual((await purgeDueAccounts(database as any)).map((one) => one.accountId), [page]);
  assert.deepEqual((await now()).slice(2), ['deleted', 0]);
  const settled = async (id: string) => Object.values((await sql.query('SELECT status,refund_status FROM bookings WHERE id=$1', [id])).rows[0] as object);
  assert.deepEqual([await settled(visits.past), await settled(visits.ahead)], [['confirmed', 'none'], ['cancelled_by_seller', 'due']]);
  assert.deepEqual((await sql.query('SELECT display_name,handle,accesslobby_organization_id AS organization FROM accounts WHERE id=$1', [page])).rows[0], { display_name: DELETED_NAME, handle: null, organization: null });
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM account_memberships WHERE account_id=$1', [page])).rows[0].n, 0);
  // Whoever closed it may take the address back; everybody in the team heard of it, and nobody's own profile changed.
  assert.equal((await sql.query("SELECT identity_id FROM handle_holds WHERE handle='glow_page'")).rows[0].identity_id, people.Owner!.identityId);
  for (const person of Object.keys(people)) {
    assert.ok((await told(person)).includes('Glow Salon’s page was closed'), person);
    assert.equal((await sql.query('SELECT display_name FROM accounts WHERE id=$1', [people[person]!.accountId])).rows[0].display_name, 'Page ' + person);
  }
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,accesslobby_organization_id) VALUES($1,'organization','Glow Salon','Free',$2)", [randomUUID(), organization]);
});
