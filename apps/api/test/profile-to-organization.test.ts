import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ReferralsService } from '../dist/auth/referrals.js';
import { IN_BETWEEN, moveProfile, previewMove, WITH_PAGE, WITH_PERSON } from '../dist/auth/profile-to-organization.js';

// M-241: a business's profile becomes its organisation's page. What belongs to whom is decided column by column.

const client = (connection: any) => ({ query: async (statement: string, params: unknown[] = []) => {
  const result = await connection.query(statement, params);
  return { rows: result.rows as any[], rowCount: result.affectedRows ?? result.rows.length };
} });
const migrations = new URL('../migrations/', import.meta.url);
const base = new PGlite();
for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) await base.exec(await readFile(new URL(file, migrations), 'utf8'));
const place = randomUUID();
await base.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,'Osu','GH','neighbourhood',true,'approved','test-fixture')", [place]);
const open = async () => { const pg: any = await base.clone(); return { ...client(pg), transaction: (fn: any) => pg.transaction((tx: any) => fn(client(tx))) } as any; };

async function person(db: any, name: string) {
  const made = { identityId: randomUUID(), accountId: randomUUID(), sessionId: randomUUID() };
  await db.query("INSERT INTO accounts(id,kind,display_name,plan,handle,country,country_source,created_at) VALUES($1,'personal',$2,'Free',$3,'GH','member','2026-12-20')", [made.accountId, name, name.toLowerCase().replace(/[^a-z]/g, '')]);
  await db.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$5,$3,$4)', [made.identityId, 'https://lobby.test', made.accountId, name, made.identityId]);
  await db.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [made.identityId, made.accountId]);
  await session(db, made.sessionId, made.identityId, made.accountId);
  return made;
}
async function session(db: any, id: string, identityId: string, accountId: string) {
  const needed = (await db.query("SELECT column_name,data_type FROM information_schema.columns WHERE table_name='auth_sessions' AND is_nullable='NO' AND column_default IS NULL AND column_name NOT IN ('id','identity_id','active_account_id')")).rows;
  const value = (c: any) => c.column_name === 'token_hash' ? id.replace(/-/g, '').repeat(2) : /timestamp/.test(c.data_type) ? new Date(Date.now() + 3600_000) : /int/.test(c.data_type) ? 30 : 'x';
  await db.query(`INSERT INTO auth_sessions(id,identity_id,active_account_id,${needed.map((c: any) => c.column_name).join(',')}) VALUES($1,$2,$3,${needed.map((_: any, i: number) => '$' + (i + 4)).join(',')})`, [id, identityId, accountId, ...needed.map(value)]);
}
const salon = () => ({ id: randomUUID(), name: 'Glow Salon Ltd' });
const move = (db: any, who: Awaited<ReturnType<typeof person>>, organization = salon(), personalName?: unknown) =>
  moveProfile(db, { pageId: who.accountId, identityId: who.identityId, sessionId: who.sessionId, organization, personalName });

test('every column that names an account says whether it stays with the page or goes with the person', async () => {
  const db = await open();
  const naming = (await db.query(`SELECT c.relname||'.'||a.attname AS name FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
    WHERE c.relkind='r' AND c.relnamespace='public'::regnamespace AND (a.attname ~ 'account_id$'
      OR EXISTS(SELECT 1 FROM pg_constraint k WHERE k.contype='f' AND k.conrelid=c.oid AND k.conkey=ARRAY[a.attnum] AND k.confrelid='accounts'::regclass))`)).rows.map((row: any) => row.name).sort();
  const decided = [...WITH_PAGE, ...WITH_PERSON, ...IN_BETWEEN].sort();
  assert.deepEqual(naming.filter((name: string) => !decided.includes(name as any)), [], 'put the column in WITH_PAGE, WITH_PERSON or IN_BETWEEN in src/auth/profile-to-organization.ts');
  assert.deepEqual(decided.filter((name, i) => !naming.includes(name) || decided[i + 1] === name), [], 'in the database once, and in one list');
});

test('each row ends where its list says, in every table', async () => {
  const db = await open(), who = await person(db, 'Glow Salon');
  const columns = (await db.query(`SELECT c.relname AS "table",a.attname AS "column",format_type(a.atttypid,NULL) AS type,a.attnotnull AS required,(d.oid IS NOT NULL OR a.attidentity<>'' OR a.attgenerated<>'') AS has_default
    FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped`)).rows;
  for (const { sql } of (await db.query(`SELECT format('ALTER TABLE %s DROP CONSTRAINT %I CASCADE',conrelid::regclass,conname) AS sql FROM pg_constraint WHERE contype IN ('c','f') AND connamespace='public'::regnamespace
    UNION ALL SELECT format('DROP TRIGGER %I ON %s',tgname,tgrelid::regclass) FROM pg_trigger WHERE NOT tgisinternal`)).rows) await db.query(sql);
  const plain = (type: string) => type === 'uuid' ? randomUUID() : type.endsWith('[]') ? [] : type === 'jsonb' ? '{}' : type === 'boolean' ? false : type === 'inet' ? '10.0.0.1' : /time|date/.test(type) ? '2026-01-01' : type === 'character' ? 'G' : /text|varying/.test(type) ? randomUUID() : 1;
  for (const name of [...WITH_PAGE, ...WITH_PERSON]) {
    const [table, column] = name.split('.');
    const values = new Map<string, unknown>([[column!, who.accountId]]);
    for (const c of columns.filter((x: any) => x.table === table && x.required && !x.has_default && x.column !== column)) values.set(c.column, plain(c.type));
    if (table === 'account_deletions') values.set('cancelled_at', '2026-01-01');
    await db.query(`INSERT INTO ${table}(${[...values.keys()].join(',')}) VALUES(${[...values].map((_, i) => '$' + (i + 1)).join(',')})`, [...values.values()]);
  }
  const { accountId, personalAccountId } = await move(db, who);
  assert.equal(accountId, who.accountId);
  const count = async (name: string, id: string) => { const [table, column] = name.split('.'); return (await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${column}=$1`, [id])).rows[0].n; };
  const wrong: string[] = [];
  for (const name of WITH_PAGE) if (name !== 'audit_events.account_id' && (await count(name, accountId) !== 1 || await count(name, personalAccountId) !== 0)) wrong.push(name);
  for (const name of WITH_PERSON) if (await count(name, accountId) !== 0 || await count(name, personalAccountId) !== 1) wrong.push(name);
  assert.deepEqual(wrong, []);
});

test('the page keeps its followers and address, and the person starts a new profile with their own history', async () => {
  const db = await open(), who = await person(db, 'Ama Braids'), fan = await person(db, 'Fan'), rude = await person(db, 'Rude'), seller = await person(db, 'Seller');
  const phone = randomUUID(); await session(db, phone, who.identityId, who.accountId);
  const offers = { own: randomUUID(), other: randomUUID() };
  for (const [id, owner] of [[offers.own, who], [offers.other, seller]] as const) await db.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES($1,$2,$3,'f','service','Braids','Neat and light braids.',$4)`, [id, owner.accountId, id, place]);
  await db.query('INSERT INTO account_follows(follower_account_id,followee_account_id) VALUES($1,$2),($2,$1)', [fan.accountId, who.accountId]);
  await db.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2),($3,$1)', [who.accountId, rude.accountId, seller.accountId]);
  await db.query(`INSERT INTO notification_settings(account_id,value) VALUES($1,'{"quiet":true}')`, [who.accountId]);
  // One enquiry each way, with words of both sides in both.
  const asked = randomUUID(), received = randomUUID();
  for (const [id, from, to, about] of [[asked, who, seller, offers.other], [received, fan, who, offers.own]] as const) {
    await db.query(`INSERT INTO enquiries(id,sender_account_id,recipient_account_id,offering_id,client_request_id,request_fingerprint,offering_snapshot) VALUES($1,$2,$3,$4,$5,'f','{}')`, [id, from.accountId, to.accountId, about, id]);
    for (const side of [from, to]) await db.query('INSERT INTO enquiry_messages(id,enquiry_id,account_id,client_request_id,body) VALUES($1,$2,$3,$5,$4)', [randomUUID(), id, side.accountId, side === who ? 'mine' : 'theirs', randomUUID()]);
  }
  await db.query(`INSERT INTO offering_reviews(id,offering_id,seller_account_id,reviewer_account_id,basis,enquiry_id,rating,body) VALUES($1,$2,$3,$4,'enquiry',$5,5,'Lovely')`, [randomUUID(), offers.other, seller.accountId, who.accountId, asked]);
  const reviewed = (await db.query('SELECT id FROM offering_reviews')).rows[0].id;
  const decision = async (kind: string, target: string) => (await db.query(`INSERT INTO moderation_actions(target_kind,target_id,target_account_id,action,reason,previous_status,new_status,actor_identity_id) VALUES($1,$2,$3,'hide','spam','visible','hidden',$4) RETURNING id`, [kind, target, who.accountId, seller.identityId])).rows[0].id;
  const decisions = { review: await decision('review', reviewed), offering: await decision('offering', offers.own) };
  await db.query(`INSERT INTO moderation_reviews(id,action_id,account_id,reason) VALUES($1,$2,$3,'Please look again')`, [randomUUID(), decisions.review, who.accountId]);
  await db.query(`INSERT INTO commerce_events(id,kind,surface,account_id) VALUES($1,'product_view','shop',$2)`, [randomUUID(), who.accountId]);
  const order = randomUUID(), message = randomUUID();
  const notices: [string, string, 'page' | 'person'][] = [['follow', `follow:${fan.accountId}:${who.accountId}`, 'page'], ['enquiry', `enquiry:${received}`, 'page'], ['enquiry_reply', `enquiry-message:${message}:${asked}`, 'person'],
    ['enquiry_reply', `enquiry-message:${message}:${received}`, 'page'], ['shop', `shop:paid:${order}`, 'person'], ['shop', `shop-store:fee:x:${order}`, 'page'], ['contact', 'contact:MT-ABCDEF:1', 'person'], ['billing', 'billing:x', 'page'], ['booking', `booking:new:${order}`, 'page']];
  for (const [kind, key] of notices) await db.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,$4,'T','B')", [randomUUID(), who.accountId, key, kind]);
  await db.query("INSERT INTO push_subscriptions(id,account_id,endpoint,p256dh,auth) VALUES($1,$2,'https://push.test/1',repeat('a',87),repeat('b',22))", [randomUUID(), who.accountId]);

  // Before EA-307 a reply's notice named only the message, which the other side wrote.
  const reply = (await db.query("SELECT id FROM enquiry_messages WHERE enquiry_id=$1 AND body='theirs'", [asked])).rows[0].id;
  notices.push(['enquiry_reply', `enquiry-message:${reply}`, 'person']);
  await db.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'enquiry_reply','T','B')", [randomUUID(), who.accountId, `enquiry-message:${reply}`]);

  const organization = salon();
  const seen = await previewMove(db, who.accountId, who.identityId, organization);
  assert.deepEqual(seen, { possible: true, reason: null, organization: 'Glow Salon Ltd', page: { name: 'Ama Braids', handle: 'amabraids', posts: 0, offers: 1, followers: 1, reviews: 0 }, personal: { name: 'Ama Braids', reviewsWritten: 1 } });
  await assert.rejects(move(db, who, organization, 'x'), /2–/);
  const moved = await move(db, who, organization, ' Ama  Mensah ');
  const mine = moved.personalAccountId;
  const account = async (id: string) => (await db.query('SELECT kind,display_name,display_name_source,handle,plan,country,accesslobby_organization_id,created_at::date::text AS since FROM accounts WHERE id=$1', [id])).rows[0];
  assert.deepEqual(await account(who.accountId), { kind: 'organization', display_name: 'Glow Salon Ltd', display_name_source: 'accesslobby', handle: 'amabraids', plan: 'Free', country: 'GH', accesslobby_organization_id: organization.id, since: '2026-12-20' });
  assert.deepEqual(await account(mine), { kind: 'personal', display_name: 'Ama Mensah', display_name_source: 'member', handle: null, plan: 'Free', country: 'GH', accesslobby_organization_id: null, since: '2026-12-20' });
  assert.equal((await db.query('SELECT account_id FROM identities WHERE id=$1', [who.identityId])).rows[0].account_id, mine);
  assert.deepEqual((await db.query('SELECT account_id,role FROM account_memberships WHERE identity_id=$1', [who.identityId])).rows.map((row: any) => [row.account_id, row.role]).sort(), [[mine, 'owner'], [who.accountId, 'owner']].sort());
  // This browser acts for the organisation; the phone is back on the person's own profile.
  const acting = async (id: string) => (await db.query('SELECT active_account_id FROM auth_sessions WHERE id=$1', [id])).rows[0].active_account_id;
  assert.deepEqual([await acting(who.sessionId), await acting(phone)], [who.accountId, mine]);
  assert.equal((await db.query('SELECT identity_id FROM push_subscriptions')).rows[0].identity_id, who.identityId);

  assert.deepEqual((await db.query('SELECT follower_account_id AS a,followee_account_id AS b FROM account_follows')).rows.map((row: any) => [row.a, row.b]).sort(), [[fan.accountId, who.accountId], [who.accountId, fan.accountId]].sort());
  assert.deepEqual((await db.query('SELECT blocker_account_id AS a,blocked_account_id AS b FROM account_blocks')).rows.map((row: any) => [row.a, row.b]).sort(),
    [[who.accountId, rude.accountId], [mine, rude.accountId], [seller.accountId, who.accountId], [seller.accountId, mine]].sort());
  assert.deepEqual((await db.query('SELECT account_id FROM notification_settings')).rows.map((row: any) => row.account_id).sort(), [who.accountId, mine].sort());
  const words = async (id: string) => (await db.query("SELECT account_id FROM enquiry_messages WHERE enquiry_id=$1 AND body='mine'", [id])).rows.map((row: any) => row.account_id);
  assert.deepEqual([await words(asked), await words(received)], [[mine], [who.accountId]]);
  const about = async (id: string) => (await db.query('SELECT target_account_id FROM moderation_actions WHERE id=$1', [id])).rows[0].target_account_id;
  assert.deepEqual([await about(decisions.review), await about(decisions.offering)], [mine, who.accountId]);
  assert.equal((await db.query('SELECT account_id FROM moderation_reviews')).rows[0].account_id, mine);
  assert.equal((await db.query('SELECT account_id FROM commerce_events')).rows[0].account_id, null);
  for (const [, key, side] of notices) assert.equal((await db.query('SELECT account_id FROM notifications WHERE event_key=$1', [key])).rows[0].account_id, side === 'page' ? who.accountId : mine, key);
  assert.deepEqual((await db.query("SELECT action,account_id FROM audit_events WHERE action IN ('organization.profile_moved','account.fresh_start_after_move') ORDER BY action")).rows, [{ action: 'account.fresh_start_after_move', account_id: mine }, { action: 'organization.profile_moved', account_id: who.accountId }]);
  // It is done once: the new profile is another one, and the old page is nobody's own profile any more.
  await assert.rejects(move(db, who, organization), /own account first/);
  assert.match((await previewMove(db, mine, who.identityId, organization)).reason!, /already has a page/);
});

test('a profile that is leaving, hidden, curated or paying stays as it is', async () => {
  const db = await open(), who = await person(db, 'Salon'), seller = await person(db, 'Seller'), organization = salon();
  const refused = async (words: RegExp) => {
    const before = (await db.query('SELECT count(*)::int AS n FROM accounts')).rows[0].n;
    assert.match((await previewMove(db, who.accountId, who.identityId, organization)).reason ?? '', words);
    await assert.rejects(move(db, who, organization), words);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM accounts')).rows[0].n, before);
  };
  await db.query("INSERT INTO account_deletions(id,account_id,due_at) VALUES($1,$2,now()+interval '30 days')", [randomUUID(), who.accountId]);
  await refused(/being deleted/);
  await db.query('UPDATE account_deletions SET cancelled_at=now()');
  await db.query("UPDATE accounts SET profile_status='hidden' WHERE id=$1", [who.accountId]);
  await refused(/hidden at the moment/);
  await db.query("UPDATE accounts SET profile_status='visible',managed=true WHERE id=$1", [who.accountId]);
  await refused(/Curated/);
  await db.query('UPDATE accounts SET managed=false WHERE id=$1', [who.accountId]);
  const offer = randomUUID();
  await db.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES($1,$2,$3,'f','service','Braids','Neat and light braids.',$4)`, [offer, seller.accountId, offer, place]);
  await db.query(`INSERT INTO bookings(id,client_account_id,seller_account_id,offering_id,client_request_id,offering_snapshot,mode,starts_at,currency,fee_minor,basis_minor,fee_reason,new_client,payment_expires_at)
    VALUES($1,$2,$3,$4,$5,'{"name":"Braids"}','salon',now()+interval '3 days','GHS',100,1000,'charged',true,now()+interval '10 minutes')`, [randomUUID(), who.accountId, seller.accountId, offer, randomUUID()]);
  await refused(/started paying/);
  await db.query("UPDATE bookings SET payment_expires_at=now()-interval '1 minute'");
  assert.equal((await previewMove(db, who.accountId, who.identityId, organization)).possible, true);
});

test('an organisation that was opened but never used gives way, with its team; one with content does not', async () => {
  const db = await open(), who = await person(db, 'Salon'), helper = await person(db, 'Helper'), rude = await person(db, 'Rude'), organization = salon(), empty = randomUUID();
  await db.query("INSERT INTO accounts(id,kind,display_name,plan,accesslobby_organization_id) VALUES($1,'organization','Glow Salon Ltd','Free',$2)", [empty, organization.id]);
  for (const one of [who, helper]) await db.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'editor')", [one.identityId, empty]);
  await db.query('UPDATE auth_sessions SET active_account_id=$2 WHERE id=$1', [helper.sessionId, empty]);
  await new ReferralsService(db).key(empty);
  await db.query("UPDATE accounts SET organization_type='business',organization_business_category='Hair salon' WHERE id=$1", [empty]);
  await db.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [empty, rude.accountId]);
  const collection = randomUUID();
  await db.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Braids')", [collection, empty]);
  await assert.rejects(move(db, who, organization), /already has a page of its own/);
  await db.query('DELETE FROM collections WHERE id=$1', [collection]);
  // Hidden by staff or by AccessLobby: its name must not come back into view this way.
  for (const [hide, show] of [["profile_status='hidden'", "profile_status='visible'"], ['accesslobby_suspended_at=now()', 'accesslobby_suspended_at=NULL']]) {
    await db.query(`UPDATE accounts SET ${hide} WHERE id=$1`, [empty]);
    await assert.rejects(move(db, who, organization), /already has a page of its own/);
    await db.query(`UPDATE accounts SET ${show} WHERE id=$1`, [empty]);
  }
  await move(db, who, organization);
  assert.deepEqual((await db.query('SELECT identity_id,role FROM account_memberships WHERE account_id=$1', [who.accountId])).rows.map((row: any) => [row.identity_id, row.role]).sort(), [[who.identityId, 'owner'], [helper.identityId, 'editor']].sort());
  assert.equal((await db.query('SELECT active_account_id FROM auth_sessions WHERE id=$1', [helper.sessionId])).rows[0].active_account_id, who.accountId);
  assert.deepEqual((await db.query('SELECT organization_type AS type,organization_business_category AS category FROM accounts WHERE id=$1', [who.accountId])).rows[0], { type: 'business', category: 'Hair salon' });
  assert.equal((await db.query('SELECT 1 FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [who.accountId, rude.accountId])).rows.length, 1);
  const closed = (await db.query('SELECT accesslobby_organization_id AS organization,profile_status FROM accounts WHERE id=$1', [empty])).rows[0];
  assert.deepEqual(closed, { organization: null, profile_status: 'hidden' });
});

test('asking whether somebody handed over a profile does not read the whole audit record', async () => {
  const db = await open();
  await db.query('SET enable_seqscan=off');
  const plan = (await db.query("EXPLAIN SELECT 1 FROM audit_events WHERE account_id=$1 AND action='account.fresh_start_after_move' LIMIT 1", [randomUUID()])).rows;
  assert.match(JSON.stringify(plan), /audit_events_profile_moved/);
});

test('when a payment holds one of the rows it gives way, tries again, and changes nothing until it can', async () => {
  const db = await open(), who = await person(db, 'Salon');
  let refusals = 2;
  const busy = { transaction: (fn: any) => refusals-- > 0 ? Promise.reject(Object.assign(new Error('lock'), { code: refusals ? '55P03' : '40P01' })) : db.transaction(fn) } as any;
  const input = { pageId: who.accountId, identityId: who.identityId, sessionId: who.sessionId, organization: salon() };
  assert.equal((await moveProfile(busy, input)).accountId, who.accountId);
  refusals = 99;
  await assert.rejects(moveProfile(busy, input), /Nothing was changed/);
});
