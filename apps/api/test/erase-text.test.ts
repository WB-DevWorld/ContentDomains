import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContentService } from '../dist/content/content.service.js';
import { APPEAL_DAYS, ContentEngagementService } from '../dist/content/content.engagement.js';
import { walletRules } from '../dist/wallet/wallet.service.js';
import { AccountDataService, purgeDueAccounts, DELETED_NAME } from '../dist/content/account-data.js';
import { DeletionSettingsService, APPEAL_WAIT_DAYS, eraseOldText, TEXT_KEPT_DAYS } from '../dist/content/erase-text.js';
import { regenerateArticle, writeLiveArticle } from '../dist/worker.js';
import { DEFAULT_WALLET_SETTINGS } from '../dist/wallet/wallet-ledger.js';

// M-177: deleting really erases. The first test fills every text column of the whole database.

const client = (connection: any) => ({ query: async (statement: string, params: unknown[] = []) => {
  const result = await connection.query(statement, params);
  return { rows: result.rows as any[], rowCount: result.affectedRows ?? result.rows.length };
} });
const open = (pg: any) => ({ pg, ...client(pg), transaction: (fn: any) => pg.transaction((tx: any) => fn(client(tx))) }) as any;
const migrations = new URL('../migrations/', import.meta.url);
const base = new PGlite();
for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) await base.exec(await readFile(new URL(file, migrations), 'utf8'));
const fresh = async () => open(await base.clone());

const MARK = 'zz-personal-zz';

/**
 * Text that stays when an account is deleted, and why. The privacy notice, section 12, says the
 * same to members. A new text column must be erased in src/content/erase-text.ts or
 * account-data.ts, or be added here with a reason; otherwise the first test fails.
 */
const KEPT: [reason: string, columns: string][] = [
  ['The sign-in record, until the time staff set; then only AccessLobby’s number (tested below)',
    'identities: display_name email issuer subject; waitlist_entries: email last_error'],
  ['Held for 30 days so nobody else takes the name at once, then deleted (tested below)',
    'handle_holds: handle'],
  ['Sealed sign-in records; they end with the deletion and are deleted a day after they expire',
    'auth_sessions: access_token_ciphertext client_id device id_token_ciphertext issuer oidc_nonce provider_sid receipt_ciphertext refresh_token_ciphertext subject token_hash'],
  ['The other person’s conversation or booking: what was said and offered to them',
    'enquiry_messages: body; enquiries: offering_snapshot; bookings: cancel_reason offering_snapshot'],
  ['Reports and moderation: what was reported, and what staff wrote and decided',
    'content_reports: details reason resolution_note; member_reports: details reason resolved_by; message_reports: details reason; report_appeals: reason decision_note; moderation_actions: new_status note previous_status reason; moderation_reviews: reason; accounts: deactivated_profile_status deactivation_reason'],
  ['The record of who did what, which the app cannot change',
    'audit_events: action metadata resource_id'],
  ['Staff notes: what was asked and decided, and why',
    'staff_requests: decision_note reason; bookings: staff_note; featured_members: created_by'],
  ['Orders: what was bought and where a still open delivery goes',
    'shop_orders: area company delivery_option delivery_option_name delivery_payment_url delivery_terms goods_payment_url lines medusa_cart_id medusa_order_id payment_refusal store woo_synced_stage; shop_store_charges: currency note reference store_key; shop_store_conversions: currency external_order store_key; shop_store_terms: currency store_key tracking_token_hash'],
  ['Until it is finished: the address of a paid order still on its way, and a booking in dispute',
    'shop_orders: contact_phone contact_whatsapp delivery_address note; bookings: dispute_note'],
  ['An invoice that was paid stays as it was issued, without the email address',
    'intel_invoices: bill_to note'],
  ['Money records: references, states and notes written by Matlao',
    'billing_invoices: medusa_order_id next_term note payment_method payment_reference payment_url; booking_debt_payments: paystack_reference; booking_seller_ledger: note; bookings: payment_status paystack_reference refund_note refund_reference subaccount_code; intel_invoices: issuer number payment_method paystack_status reference; paystack_transactions: access_code authorization_url channel gateway_response reference status; promote_plan_credits: currency plan; promotion_bundles: currency note payment_url; promotion_campaigns: interests note payment_url placements refund_reason; promotion_ledger: idempotency_key; ad_sponsorships: interests note quote spot_key; wallet_topups: currency medusa_order_id note payment_method payment_reference payment_url provider'],
  ['Counts without a name: views, taps and how people joined',
    'ad_sponsor_views: viewer_key; commerce_events: product_ref visitor_hash; promotion_impressions: viewer_key; promotion_invalid_traffic: reason; shop_store_clicks: product_id store_key visitor_hash; signup_sources: utm_campaign utm_medium utm_source; usage_events: event_key kind; write_limit_counts: action; invite_codes: code; featured_activations: plan'],
  ['Settings of an account, not words: country, currency and codes',
    'accounts: country currency managed_import_key organization_business_category'],
  ['Addresses of files that the worker deletes, and technical facts about them',
    'media_assets: content_type derivative_key generation_model object_key original_version_id rendered_content_type share_key small_key upload_key; media_placements: content_type object_key provider public_url; article_runs: transcribe_model transcribe_provider writer_model writer_provider'],
  ['Random numbers and fingerprints that stop a double tap from posting twice',
    'posts: client_request_id domain_id request_fingerprint; post_comments: client_request_id; content_offerings: client_request_id request_fingerprint; content_reports: client_request_id; enquiries: client_request_id request_fingerprint; enquiry_messages: client_request_id; bookings: client_request_id'],
  ['Places belong to everyone',
    'place_requests: name parent_name review_note; place_reviews: evidence_note source_url'],
  ['Matlao’s own settings and research, which only name the staff member who changed them',
    'content_domains: id; keyword_batches: domain_id language locality source_detail; keyword_records: keyword keyword_key; platform_secrets: ciphertext last4; platform_settings: key value; ranking_entries: evidence style_name; ranking_lists: domain_id methodology sources topic withdrawn_reason; survey_questions: choices placements prompt topic'],
];
const kept = KEPT.flatMap(([, list]) => list.split('; ').flatMap((part) => { const [table, names] = part.split(': '); return names!.split(' ').map(name => `${table}.${name}`); })).sort();

type Column = { table: string; column: string; type: string; required: boolean; default: string | null; ref: string | null };
/** Two of everything: one live, one the member had already deleted, archived or closed. */
const STATES: Record<string, Record<string, string[]>> = {
  posts: { status: ['published', 'deleted'] }, post_comments: { status: ['visible', 'deleted'] }, content_offerings: { status: ['active', 'archived'] },
  collections: { deleted_at: ['', '2026-01-01'] }, media_assets: { status: ['ready', 'deleted'] }, accounts: { kind: ['personal', 'personal'] },
  // One that is still open and paid: the other side still has to deliver, decide or keep the invoice.
  shop_orders: { stage: ['awaiting-payment', 'ready-to-dispatch'] }, intel_invoices: { status: ['open', 'paid'] }, bookings: { status: ['awaiting_payment', 'disputed'] },
};

/** Fills every text column of every table that hangs off one member, and returns what was filled. */
async function fillEverything(db: any, member: string) {
  const enums = new Map<string, string>();
  for (const { table, def } of (await db.query("SELECT conrelid::regclass::text AS table,pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE contype='c'")).rows) {
    const found = /\(?(\w+) = ANY \(ARRAY\['([^']+)'/.exec(def);
    if (found) enums.set(`${table}.${found[1]}`, found[2]!);
  }
  const columns: Column[] = (await db.query(`SELECT c.relname AS table,a.attname AS column,format_type(a.atttypid,NULL) AS type,a.attnotnull AS required,pg_get_expr(d.adbin,d.adrelid) AS default,
      (SELECT f.confrelid::regclass::text FROM pg_constraint f WHERE f.contype='f' AND f.conrelid=c.oid AND f.conkey=ARRAY[a.attnum] LIMIT 1) AS ref
    FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
    WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped AND a.attgenerated='' ORDER BY 1,a.attnum`)).rows;
  for (const { sql } of (await db.query(`SELECT format('ALTER TABLE %s DROP CONSTRAINT %I CASCADE',conrelid::regclass,conname) AS sql FROM pg_constraint WHERE contype IN ('c','f') AND connamespace='public'::regnamespace
    UNION ALL SELECT format('DROP TRIGGER %I ON %s',tgname,tgrelid::regclass) FROM pg_trigger WHERE NOT tgisinternal`)).rows) await db.query(sql);
  const tables = [...new Set(columns.map(c => c.table))];
  // A table is about the member when it points at one, however many steps away.
  const about = new Set(['accounts', 'identities']);
  const isAbout = (c: Column) => (c.ref !== null && about.has(c.ref)) || /(^|_)account_id$/.test(c.column);
  for (let grew = true; grew;) { grew = false; for (const c of columns) if (!about.has(c.table) && isAbout(c)) { about.add(c.table); grew = true; } }
  const ids = new Map(tables.map(table => [table, table === 'accounts' ? [member, member] : [randomUUID(), randomUUID()]]));
  const filled: string[] = [];
  for (const table of tables.filter(t => about.has(t) || t === 'waitlist_entries')) for (const n of [0, 1]) {
    const values = new Map<string, unknown>();
    for (const c of columns.filter(x => x.table === table)) {
      const key = `${table}.${c.column}`, state = STATES[table]?.[c.column];
      if (state) values.set(c.column, state[n] || null);
      else if (c.type === 'uuid') values.set(c.column, c.column === 'id' ? ids.get(table)![n] : c.ref ? ids.get(c.ref)![n] : /(^|_)account_id$/.test(c.column) ? member : c.required ? randomUUID() : null);
      else if (enums.has(key)) { if (c.default === null) values.set(c.column, enums.get(key)); }
      else if (c.type === 'text' || c.type === 'character varying') { values.set(c.column, `${MARK} ${key} ${n}`); filled.push(key); }
      else if (c.type === 'jsonb') { values.set(c.column, JSON.stringify({ displayName: `${MARK} ${key}` })); filled.push(key); }
      else if (c.type === 'text[]') { values.set(c.column, [`${MARK} ${key}`]); filled.push(key); }
      else if (c.required && c.default === null) values.set(c.column, c.type.endsWith('[]') ? [] : c.type === 'boolean' ? false : /time|date/.test(c.type) ? '2026-01-01' : c.type === 'character' ? 'G' : 1);
    }
    const names = [...values.keys()];
    await db.query(`INSERT INTO ${table}(${names.join(',')}) VALUES(${names.map((_, i) => '$' + (i + 1)).join(',')}) ON CONFLICT DO NOTHING`, [...values.values()]);
  }
  return [...new Set(filled)];
}
const left = async (db: any, filled: string[]) => {
  const found: string[] = [];
  for (const key of filled) { const [table, column] = key.split('.'); if ((await db.query(`SELECT 1 FROM ${table} WHERE ${column}::text LIKE '%${MARK}%' LIMIT 1`)).rows.length) found.push(key); }
  return found.sort();
};

test('after a deletion, no text of the member is left except what is listed as kept (M-177)', async () => {
  const db = await fresh(), member = randomUUID();
  const filled = await fillEverything(db, member);
  assert.ok(filled.length > 150, `only ${filled.length} columns filled`);
  await db.query('DELETE FROM account_deletions');
  await db.query('DELETE FROM wallet_entries');
  await db.query("INSERT INTO account_deletions(id,account_id,requested_at,due_at) VALUES($1,$2,now()-interval '31 days',now()-interval '1 day')", [randomUUID(), member]);
  assert.equal((await purgeDueAccounts(db)).length, 1);
  assert.deepEqual(await left(db, filled), kept);
});

type Person = { identityId: string; accountId: string; plan: string; displayName: string; kind: string };
async function person(db: any, displayName: string): Promise<Person> {
  const made = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Pro', displayName, kind: 'personal' };
  await db.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Pro')", [made.accountId, displayName]);
  await db.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [made.identityId, 'https://erase.example.test', made.identityId, made.accountId, displayName, `${made.identityId}@example.test`]);
  return made;
}
async function post(db: any, owner: Person) {
  const place = randomUUID(), collection = randomUUID(), asset = randomUUID(), id = randomUUID();
  await db.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,$2,'GH','neighbourhood',true,'approved','test-fixture')", [place, 'Place ' + place]);
  await db.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [collection, owner.accountId, 'Collection ' + id]);
  await db.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,'audio','ready','my voice.m4a',$3,$4,'audio/mp4',500,61,now()+interval '1 hour')`, [asset, owner.accountId, 'original/' + asset, 'upload/' + asset]);
  await db.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,title,article,narration_asset_id,status,published_at)
    VALUES($1,$2,$3,'f',$4,$5,'A caption','A title','An article',$6,'published',now())`, [id, owner.accountId, randomUUID(), collection, place, asset]);
  await db.query("INSERT INTO article_versions(post_id,article,source) VALUES($1,'An earlier article','ai')", [id]);
  return id;
}
const makeDue = (db: any, who: Person) => db.query("UPDATE account_deletions SET requested_at=now()-interval '31 days',due_at=now()-interval '1 day' WHERE account_id=$1", [who.accountId]);
const one = async (db: any, sql: string, ...values: unknown[]) => (await db.query(sql, values)).rows[0];

test('other people’s notifications no longer name or quote a deleted member, and keep the rest (M-177)', async () => {
  const db = await fresh(), leaver = await person(db, 'Leaving Lena'), friend = await person(db, 'Friend'), third = await person(db, 'Third');
  const content = new ContentService(db), engagement = new ContentEngagementService(db, content);
  const theirs = await post(db, friend);
  for (const who of [leaver, third]) {
    await engagement.setFollow(who, friend.accountId, true);
    await engagement.setLike(who, theirs, true);
    await engagement.createComment(who, theirs, { message: `Words of ${who.displayName}`, clientRequestId: randomUUID() });
  }
  const told = async () => (await db.query('SELECT title,body FROM notifications WHERE account_id=$1', [friend.accountId])).rows.map((n: any) => `${n.title} ${n.body}`);
  assert.equal((await told()).length, 6);
  await new AccountDataService(db).requestDeletion(leaver, { confirm: 'DELETE' });
  await makeDue(db, leaver);
  await purgeDueAccounts(db);
  const after = await told();
  assert.equal(after.length, 3);
  assert.ok(after.every((text: string) => text.includes('Third') && !text.includes('Lena')));
});

test('notices about a recommended service go with either person, and other people’s stay (M-177, M-220)', async () => {
  const db = await fresh(), leaver = await person(db, 'Leaving Lena'), friend = await person(db, 'Friend'), third = await person(db, 'Third');
  const content = new ContentService(db), engagement = new ContentEngagementService(db, content);
  const service = async (owner: Person, name: string) => {
    const id = randomUUID();
    await db.query("INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,status,place_id) SELECT $1,$2,$4,'f','service',$3,'Words','active',place_id FROM posts WHERE id=$5", [id, owner.accountId, name, randomUUID(), await post(db, owner)]);
    return id;
  };
  const braids = await service(friend, 'Braids'), fade = await service(leaver, 'Lena fade');
  await engagement.attachOffering(leaver, await post(db, leaver), { offeringId: braids });
  await engagement.attachOffering(third, await post(db, third), { offeringId: braids });
  const shown = await post(db, third);
  await engagement.attachOffering(third, shown, { offeringId: fade });
  await engagement.removeAttachment(leaver, shown);
  const told = async (who: Person) => (await db.query('SELECT title,body FROM notifications WHERE account_id=$1 ORDER BY title', [who.accountId])).rows.map((n: any) => `${n.title} ${n.body}`);
  assert.equal((await told(friend)).length, 2);
  assert.match((await told(third))[0], /Lena fade/);
  await new AccountDataService(db).requestDeletion(leaver, { confirm: 'DELETE' });
  await makeDue(db, leaver);
  await purgeDueAccounts(db);
  assert.equal((await told(friend)).length, 1);
  assert.match((await told(friend))[0], /Third recommended/);
  assert.deepEqual(await told(third), []);
});

test('text of a deleted post or comment is erased after 30 days, not before, and not while staff decide (M-177)', async () => {
  const db = await fresh(), owner = await person(db, 'Owner'), friend = await person(db, 'Friend');
  const content = new ContentService(db), engagement = new ContentEngagementService(db, content);
  const [old, recent, reported, live] = [await post(db, owner), await post(db, owner), await post(db, owner), await post(db, owner)];
  const comment = (await engagement.createComment(owner, live, { message: 'Take this back', clientRequestId: randomUUID() }) as any).comment.id;
  await engagement.deleteComment(owner, comment);
  for (const id of [old, recent, reported]) await content.deletePost(owner, id);
  await db.query("INSERT INTO content_reports(id,account_id,post_id,client_request_id,reason,details,status) VALUES($1,$2,$3,$4,'other','Look at this','pending')", [randomUUID(), friend.accountId, reported, randomUUID()]);
  // M-173: someone asked about the look, so the first line of its caption is on their enquiry too.
  const ask = randomUUID();
  await db.query(`INSERT INTO enquiries(id,sender_account_id,recipient_account_id,client_request_id,request_fingerprint,post_id,offering_snapshot) VALUES($1,$2,$3,$4,'f',$5,'{"kind":"look","name":"A caption"}')`, [ask, friend.accountId, owner.accountId, randomUUID(), old]);
  const age = (id: string, days: number) => db.query('UPDATE posts SET deleted_at=now()-make_interval(days => $2) WHERE id=$1', [id, days]);
  // The report was dismissed and the person who sent it asked for another review.
  const appealed = await post(db, owner), dismissed = randomUUID();
  await content.deletePost(owner, appealed);
  await db.query("INSERT INTO content_reports(id,account_id,post_id,client_request_id,reason,details,status) VALUES($1,$2,$3,$4,'other','Look at this','dismissed')", [dismissed, friend.accountId, appealed, randomUUID()]);
  await db.query("INSERT INTO report_appeals(id,source,report_id,account_id,reason) VALUES($1,'content',$2,$3,'Please look again')", [randomUUID(), dismissed, friend.accountId]);
  await age(appealed, TEXT_KEPT_DAYS + 1); await age(old, TEXT_KEPT_DAYS + 1); await age(reported, TEXT_KEPT_DAYS + 1); await age(recent, TEXT_KEPT_DAYS - 1);
  assert.equal((await eraseOldText(db)).posts, 1);
  const text = async (id: string) => { const row = await one(db, 'SELECT caption,title,article,(SELECT count(*)::int FROM article_versions WHERE post_id=p.id) AS versions FROM posts p WHERE id=$1', id); return [row.caption, row.title, row.article, row.versions]; };
  assert.deepEqual(await text(old), ['', null, null, 0]);
  assert.deepEqual((await one(db, 'SELECT offering_snapshot AS s FROM enquiries WHERE id=$1', ask)).s, { kind: 'look', name: 'A look' });
  for (const id of [recent, reported, appealed, live]) assert.deepEqual(await text(id), ['A caption', 'A title', 'An article', 1]);
  // The 30 days of a comment start when the worker first sees it deleted.
  assert.equal((await one(db, 'SELECT body FROM post_comments WHERE id=$1', comment)).body, 'Take this back');
  await db.query("UPDATE post_comments SET deleted_at=deleted_at-interval '31 days' WHERE id=$1", [comment]);
  await db.query("INSERT INTO member_reports(id,account_id,target_kind,target_id,reason,details,status) VALUES($1,$2,'comment',$3,'other','Look','resolved')", [dismissed, friend.accountId, comment]);
  await db.query("INSERT INTO report_appeals(id,source,report_id,account_id,reason) VALUES($1,'member',$2,$3,'Please look again')", [randomUUID(), dismissed, friend.accountId]);
  await db.query("UPDATE content_reports SET status='resolved',resolved_at=now()");
  assert.equal(APPEAL_WAIT_DAYS, APPEAL_DAYS + 1);
  assert.equal((await eraseOldText(db)).posts, 0, 'an appeal can still come');
  await db.query("UPDATE content_reports SET resolved_at=now()-interval '9 days'");
  assert.deepEqual([(await eraseOldText(db)).comments, (await one(db, 'SELECT caption FROM posts WHERE id=$1', appealed)).caption], [0, 'A caption']);
  await db.query("UPDATE report_appeals SET status='kept'");
  const second = await eraseOldText(db);
  assert.deepEqual([second.posts, second.comments], [1, 1]);
  assert.deepEqual(await text(reported), ['', null, null, 0]);
  assert.equal((await one(db, 'SELECT body FROM post_comments WHERE id=$1', comment)).body, '[deleted]');
  const third = await eraseOldText(db);
  assert.deepEqual([third.posts, third.comments, third.accounts, third.signIns], [0, 0, 0, 0]);
});

test('accounts deleted before this release lose their left-over text too; people who came back keep theirs (M-177)', async () => {
  const db = await fresh(), gone = await person(db, 'Gone'), kept = await person(db, 'Changed their mind');
  for (const who of [gone, kept]) {
    const id = await post(db, who);
    await db.query("UPDATE posts SET status='deleted',deleted_at=now() WHERE id=$1", [id]);
    await db.query("UPDATE accounts SET billing_name='A name on receipts' WHERE id=$1", [who.accountId]);
    await db.query(`INSERT INTO account_deletions(id,account_id,requested_at,due_at,${who === gone ? 'completed_at' : 'cancelled_at'}) VALUES($1,$2,now()-interval '40 days',now()-interval '10 days',now())`, [randomUUID(), who.accountId]);
  }
  assert.equal((await eraseOldText(db)).accounts, 1);
  const state = (who: Person) => one(db, 'SELECT a.billing_name,p.caption FROM accounts a JOIN posts p ON p.account_id=a.id WHERE a.id=$1', who.accountId);
  assert.deepEqual(await state(gone), { billing_name: null, caption: '' });
  assert.deepEqual(await state(kept), { billing_name: 'A name on receipts', caption: 'A caption' });
  assert.equal((await eraseOldText(db)).accounts, 0);
});

test('the sign-in name and email go after the time staff set, only for people who stayed away (M-177)', async () => {
  const db = await fresh(), admin = await person(db, 'Admin'), gone = await person(db, 'Gone'), later = await person(db, 'Later'), back = await person(db, 'Back again');
  await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
  const settings = new DeletionSettingsService(db);
  for (const [who, days] of [[gone, 91], [later, 89], [back, 91]] as const) await db.query("INSERT INTO account_deletions(id,account_id,requested_at,due_at,completed_at) VALUES($1,$2,now()-interval '200 days',now()-interval '170 days',now()-make_interval(days => $3))", [randomUUID(), who.accountId, days]);
  const again = await person(db, 'Fresh start');
  await db.query('UPDATE identities SET account_id=$2 WHERE id=$1', [back.identityId, again.accountId]);
  await db.query("INSERT INTO waitlist_entries(id,email) VALUES($1,$2),($3,'someone@example.test')", [randomUUID(), `${gone.identityId.toUpperCase()}@example.test`, randomUUID()]);
  await db.query("INSERT INTO handle_holds(handle,account_id,reason,released_at,held_until) VALUES('gone_one',$1,'deleted',now()-interval '40 days',now()-interval '10 days'),('later_one',$2,'deleted',now(),now()+interval '30 days')", [gone.accountId, later.accountId]);

  await assert.rejects(settings.view(gone), /Matlao staff/);
  await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'finance')", [later.identityId]);
  await assert.rejects(settings.view(later), /Matlao staff/);
  await assert.rejects(settings.update(gone, { signInKeptDays: 1 }), /Only admins/);
  for (const bad of [0, 1.5, '90', undefined, 5000]) await assert.rejects(settings.update(admin, { signInKeptDays: bad }), /whole number of days/);
  assert.equal((await settings.view(admin)).settings.signInKeptDays, 90, 'the owner chose 90 days');
  await settings.update(admin, { signInKeptDays: null });
  assert.equal((await eraseOldText(db)).signIns, 0, 'no time set: nothing is erased');
  assert.deepEqual(await settings.update(admin, { signInKeptDays: 90 }), { settings: { signInKeptDays: 90 }, stillNamed: 2 });
  assert.equal((await eraseOldText(db)).signIns, 1);

  const record = (who: Person) => one(db, 'SELECT display_name,email,subject FROM identities WHERE id=$1', who.identityId);
  assert.deepEqual(await record(gone), { display_name: DELETED_NAME, email: null, subject: gone.identityId });
  assert.equal((await record(later)).display_name, 'Later');
  assert.equal((await record(back)).display_name, 'Back again');
  assert.deepEqual((await db.query('SELECT email FROM waitlist_entries')).rows, [{ email: 'someone@example.test' }]);
  assert.deepEqual((await db.query('SELECT handle FROM handle_holds')).rows, [{ handle: 'later_one' }]);
  assert.equal((await eraseOldText(db)).signIns, 0);
});

test('a member may give up wallet credit to delete, only where Matlao allows it, and only on the last day (M-177)', async () => {
  const db = await fresh(), member = await person(db, 'Has credit'), data = new AccountDataService(db);
  const credit = (minor: number) => db.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id) VALUES($1,$2,'top_up',$3,'GHS','wallet_topup',$4)", [randomUUID(), member.accountId, minor, randomUUID()]);
  const balance = async () => Number((await one(db, 'SELECT sum(amount_minor) AS n FROM wallet_entries WHERE account_id=$1', member.accountId)).n);
  await credit(2500);
  // Off by default, whatever the browser sends.
  assert.equal((await data.accountState(member)).canGiveUpCredit, false);
  await assert.rejects(data.requestDeletion(member, { confirm: 'DELETE', giveUpCredit: true }), /can’t be deleted yet/);
  await db.query("INSERT INTO commercial_settings(key,value,updated_by) VALUES('wallet',$1::jsonb,'test') ON CONFLICT(key) DO UPDATE SET value=excluded.value", [JSON.stringify({ ...DEFAULT_WALLET_SETTINGS, giveUpToDelete: true })]);
  assert.equal((await data.accountState(member)).canGiveUpCredit, true);
  assert.match(walletRules({ giveUpToDelete: true }).at(-1)!, /give up what is left/, 'the wallet page tells the same');
  assert.match(walletRules({ giveUpToDelete: false }).at(-1)!, /can’t be deleted until/);
  await assert.rejects(data.requestDeletion(member, { confirm: 'DELETE' }), /can’t be deleted yet/);
  assert.equal((await data.requestDeletion(member, { confirm: 'DELETE', giveUpCredit: true })).deletion.givesUpCredit, true);
  assert.equal(await balance(), 2500, 'the credit can still be spent, or the deletion cancelled');
  await data.cancelDeletion(member);
  assert.equal(await balance(), 2500);
  await data.requestDeletion(member, { confirm: 'DELETE', giveUpCredit: true });
  await credit(100);
  await makeDue(db, member);
  // Switched off meanwhile: the money and the account stay.
  const allow = (on: boolean) => db.query("UPDATE commercial_settings SET value=jsonb_set(value,'{giveUpToDelete}',to_jsonb($1::boolean)) WHERE key='wallet'", [on]);
  await allow(false);
  assert.equal((await purgeDueAccounts(db)).length, 0);
  assert.equal(await balance(), 2600);
  await allow(true);
  assert.equal((await data.accountState(member)).deactivatedBy, 'owner');
  await db.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [member.identityId, member.accountId]);
  await data.reactivate(member);
  await data.requestDeletion(member, { confirm: 'DELETE', giveUpCredit: true });
  await makeDue(db, member);
  assert.equal((await purgeDueAccounts(db)).length, 1);
  assert.equal(await balance(), 0);
  assert.deepEqual(await one(db, "SELECT amount_minor::int AS n,reference_type FROM wallet_entries WHERE account_id=$1 AND kind='forfeit'", member.accountId), { n: -2600, reference_type: 'account_deletion' });
});

test('an article that is being written while its post is erased is not put back (M-177)', async () => {
  const words = Array.from({ length: 320 }, (_, n) => `word${n}`).join(' ');
  for (const kind of ['write-article', 'regenerate-article'] as const) {
    const db = await fresh(), owner = await person(db, 'Owner'), id = await post(db, owner), job = { id: randomUUID(), kind, payload: { postId: id }, attempts: 1, lease_token: randomUUID() };
    await db.query("UPDATE posts SET article=$2,article_status=$3,article_regeneration=$4,narration_transcript='Spoken words' WHERE id=$1", [id, kind === 'write-article' ? null : 'An article', kind === 'write-article' ? 'writing' : 'ready', kind === 'write-article' ? null : 'pending']);
    await db.query("INSERT INTO jobs(id,kind,payload,status,attempts,lease_token,locked_until) VALUES($1,$2,$3,'running',1,$4,now()+interval '5 minutes')", [job.id, kind, JSON.stringify(job.payload), job.lease_token]);
    let asked = 0;
    const enrichment = { labels: { transcribeProvider: 'openai', transcribeModel: 'a', writerProvider: 'openai', writerModel: 'b' }, transcribe: async () => 'Spoken words', write: async () => {
      asked++;
      await new AccountDataService(db).requestDeletion(owner, { confirm: 'DELETE' });
      await makeDue(db, owner);
      assert.equal((await purgeDueAccounts(db)).length, 1);
      return { article: words, grounded: true, keywords: ['kept'], usage: { inputTokens: 1, outputTokens: 1 } };
    } };
    const run = () => kind === 'write-article' ? writeLiveArticle(db, job as any, { enrichment: enrichment as any, readNarration: async () => new Uint8Array([1]) }) : regenerateArticle(db, job as any, { enrichment: enrichment as any });
    await run();
    await run();
    assert.equal((await one(db, 'SELECT count(*)::int AS n FROM article_runs WHERE post_id=$1', id)).n, 1, 'what the writer cost is still counted');
    assert.equal(asked, 1, 'the second time nothing is sent to the writer');
    assert.deepEqual(await one(db, 'SELECT article,narration_transcript,article_keywords,(SELECT count(*)::int FROM article_versions WHERE post_id=p.id) AS versions FROM posts p WHERE id=$1', id), { article: null, narration_transcript: null, article_keywords: [], versions: 0 });
  }
});
