import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { DatabaseService, type SqlClient } from '../../database.js';
import type { ActingAccount } from '../../content/content.service.js';
import { isStagingOrigin } from '../../billing/woocommerce.js';
import { loadSettings } from '../../billing/plan-settings.js';
import { newLinkToken } from '../../content/privacy.js';
import { keywordKey } from '../research.service.js';
import { storageClient } from '../../media.js';
import { deleteStoredObjects } from '../../storage-deletions.js';
import {
  ACCOUNTS, AUDIO, BAGS, BLOCKS, COMMENTS, COMMENT_REPORTERS, COMMERCE_EVENTS, CURATED, DELETIONS, DRAFTS, ENQUIRIES, EVENT_PREFIX, FEATURED, FOLLOWS, INVITES,
  KEYWORD_BATCHES, KEY_PREFIX, LIBRARY, LIKES, MEMBERSHIPS, MODERATION, NOTIFICATIONS, OFFERINGS, ORDERS, PLACES, PLACE_REQUESTS, PLACE_SOURCE, POSTS, POST_REPORTS, PROFILE_REPORTS, RANKINGS, RANKING_METHOD, RANKING_SOURCE, RANKING_TOPIC,
  PROMOTIONS, SAVES, TEST_ISSUER, WAITLIST_PREFIX, type TestAccount, type TestComment,
} from './catalog.js';

/** A Commons file as Matlao stores it: the bytes plus where they came from. */
export type SourcedFile = { bytes: Uint8Array; contentType: string; credit: string; licence: string };
export type MediaSource = (titles: string[]) => Promise<Map<string, () => Promise<SourcedFile>>>;
export type ObjectStore = { put(key: string, bytes: Uint8Array, contentType: string): Promise<void>; remove(db: DatabaseService, keys: string[]): Promise<void> };

type Row = Record<string, any>;
type Progress = { phase: 'idle' | 'uploading' | 'publishing' | 'finishing' | 'done' | 'failed'; filesDone: number; filesTotal: number; problems: string[]; startedAt: string | null; finishedAt: string | null };

const UA = 'MatlaoStagingTestData/1.0 (staging test data; https://staging.matlao.com)';
// Collection privacy follows the plan rules: private Basic+, one person Plus+, link Pro+.
const COLLECTION_PRIVACY: Record<string, { visibility: 'private' | 'person' | 'link'; shareWith?: string[] }> = {
  'esi:Braiding videos': { visibility: 'private' },
  'academy:Class demos': { visibility: 'private' },
  'abena:Wig builds': { visibility: 'person', shareWith: ['efua', '$caller'] },
  'efua:Behind the scenes': { visibility: 'person', shareWith: ['adwoa'] },
  'akosua:Wash day': { visibility: 'person', shareWith: ['nana'] },
  'kwame:Videos': { visibility: 'link' },
  'kojo:Fades': { visibility: 'link' },
  'adwoa:Festival work': { visibility: 'link' },
};
const kindOf = (title: string): 'image' | 'video' | 'audio' => /\.(webm|ogv|mp4)$/i.test(title) ? 'video' : /\.(ogg|oga|opus|mp3|wav)$/i.test(title) ? 'audio' : 'image';
const clip = (text: string, max: number) => text.replace(/\s+/g, ' ').trim().slice(0, max);
const fingerprint = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Reads licence, author and the file itself from Wikimedia Commons. */
export const commonsSource: MediaSource = async (titles) => {
  const found = new Map<string, () => Promise<SourcedFile>>();
  for (let start = 0; start < titles.length; start += 40) {
    const batch = titles.slice(start, start + 40);
    const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&prop=imageinfo&iiprop=url|mime|extmetadata'
      + '&iiextmetadatafilter=LicenseShortName|Artist&iiurlwidth=1920&titles=' + encodeURIComponent(batch.map((title) => 'File:' + title).join('|'));
    const response = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`Wikimedia Commons answered ${response.status}.`);
    const body = await response.json() as { query?: { normalized?: { from: string; to: string }[]; pages?: Row[] } };
    const renamed = new Map((body.query?.normalized ?? []).map((n) => [n.to, n.from]));
    for (const page of body.query?.pages ?? []) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const title = String(renamed.get(page.title) ?? page.title).replace(/^File:/, '');
      const kind = kindOf(title);
      const fileUrl: string = kind === 'image' && info.thumburl ? info.thumburl : info.url;
      const meta = info.extmetadata ?? {};
      const artist = clip(String(meta.Artist?.value ?? 'Unknown author').replace(/<[^>]+>/g, ''), 150) || 'Unknown author';
      const licence = clip(`${meta.LicenseShortName?.value ?? 'See source'} · ${info.descriptionurl}`, 500);
      const contentType = kind === 'image' ? (String(info.mime).startsWith('image/png') ? 'image/png' : 'image/jpeg') : kind === 'video' ? 'video/webm' : 'audio/ogg';
      found.set(title, async () => {
        let last: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const file = await fetch(fileUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(180000) });
            if (!file.ok) throw new Error(`HTTP ${file.status}`);
            const bytes = new Uint8Array(await file.arrayBuffer());
            if (!bytes.byteLength || bytes.byteLength > 64 * 1024 * 1024) throw new Error('unexpected size');
            return { bytes, contentType, credit: clip(`${artist} via Wikimedia Commons`, 200), licence };
          } catch (error) { last = error; await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1))); }
        }
        throw new Error(`${title} could not be downloaded (${last instanceof Error ? last.message : 'error'}).`);
      });
    }
  }
  return found;
};

export const bucketStore: ObjectStore = {
  async put(key, bytes, contentType) {
    await storageClient().send(new PutObjectCommand({ Bucket: process.env.B2_BUCKET, Key: key, Body: bytes, ContentType: contentType, CacheControl: 'private, no-store' }), { abortSignal: AbortSignal.timeout(120000) });
  },
  // Failed deletions go to the shared storage_deletions retry queue.
  async remove(db, keys) { for (let i = 0; i < keys.length; i += 25) await deleteStoredObjects(db, storageClient(), keys.slice(i, i + 25).map((Key) => ({ Key }))); },
};

/**
 * Staging test data (M-082). An admin loads a full set of sample accounts, posts and
 * activity covering every Matlao feature, and removes all of it again with one action.
 * Refused unless APP_ORIGIN is plainly staging or local (the M-056 rule), so it can
 * never run on matlao.com. Every account carries the test-data: import key, every
 * identity the test issuer, which nothing can sign in with; removal follows them.
 */
@Injectable()
export class TestDataService {
  source: MediaSource = commonsSource;
  store: ObjectStore = bucketStore;
  env: NodeJS.ProcessEnv = process.env;
  /** Polling for posts to go live; tests shorten it. */
  waitMs = 20 * 60 * 1000;
  pollMs = 15000;
  private running: Promise<void> | null = null;
  private progress: Progress = { phase: 'idle', filesDone: 0, filesTotal: 0, problems: [], startedAt: null, finishedAt: null };

  constructor(private readonly db: DatabaseService) {}

  async status(account: ActingAccount) {
    await this.requireAdmin(this.db, account);
    return this.describe();
  }

  /** Creates the data (once) and then uploads media and finishes in the background. */
  async load(account: ActingAccount) {
    await this.requireAdmin(this.db, account);
    this.requireStaging();
    if (this.running) return this.describe();
    const existing = await this.db.query("SELECT count(*)::int AS n FROM accounts WHERE managed_import_key LIKE $1", [KEY_PREFIX + '%']);
    if (!existing.rows[0].n) await this.db.transaction((client) => this.create(client, account));
    this.progress = { phase: 'uploading', filesDone: 0, filesTotal: 0, problems: [], startedAt: new Date().toISOString(), finishedAt: null };
    this.running = this.finish().catch((error) => { this.progress.phase = 'failed'; this.progress.problems.push(error instanceof Error ? error.message : String(error)); })
      .finally(() => { this.running = null; this.progress.finishedAt = new Date().toISOString(); });
    return this.describe();
  }

  /** Waits for a background load to end (tests and the command line). */
  async settled() { await this.running; }

  /** Removes every test account and everything that hangs off it, then their stored files. */
  async remove(account: ActingAccount) {
    await this.requireAdmin(this.db, account);
    this.requireStaging();
    if (this.running) throw new ConflictException('Test data is still loading. Try again when it has finished.');
    const keys = await this.db.transaction((client) => this.purge(client));
    if (keys.length) await this.store.remove(this.db, keys).catch(() => undefined);
    this.progress = { phase: 'idle', filesDone: 0, filesTotal: 0, problems: [], startedAt: null, finishedAt: null };
    await this.db.query("INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,'test_data.removed',$3::uuid,$4::jsonb)",
      [randomUUID(), account.identityId, account.accountId, JSON.stringify({ files: keys.length })]);
    return this.describe();
  }

  private requireStaging() {
    if (!isStagingOrigin(this.env)) throw new ForbiddenException('Test data can only be loaded or removed on staging or a local copy, never on matlao.com.');
  }

  private async requireAdmin(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
    const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
  }

  private async describe() {
    const one = async (sql: string) => (await this.db.query(sql, [KEY_PREFIX + '%'])).rows;
    const T = "(SELECT id FROM accounts WHERE managed_import_key LIKE $1)";
    const accounts = await one(`SELECT kind,plan,count(*)::int AS n FROM accounts WHERE managed_import_key LIKE $1 GROUP BY kind,plan ORDER BY kind,plan`);
    const posts = await one(`SELECT status,count(*)::int AS n FROM posts WHERE account_id IN ${T} GROUP BY status ORDER BY status`);
    const media = await one(`SELECT status,count(*)::int AS n FROM media_assets WHERE account_id IN ${T} GROUP BY status ORDER BY status`);
    const rankings = Number((await this.db.query('SELECT count(*)::int AS n FROM ranking_lists WHERE topic=$1', [RANKING_TOPIC])).rows[0].n);
    const sum = (rows: Row[]) => rows.reduce((total, row) => total + Number(row.n), 0);
    return {
      allowed: isStagingOrigin(this.env),
      loaded: sum(accounts) > 0,
      running: Boolean(this.running),
      progress: this.progress,
      accounts: { total: sum(accounts), byPlan: accounts.map((row) => ({ kind: row.kind, plan: row.plan, count: Number(row.n) })) },
      posts: { total: sum(posts), byStatus: Object.fromEntries(posts.map((row) => [row.status, Number(row.n)])) },
      rankings,
      media: { total: sum(media), byStatus: Object.fromEntries(media.map((row) => [row.status, Number(row.n)])) },
    };
  }

  /** Phase one: every row, in one transaction. Media rows wait as 'pending' until their file is stored. */
  private async create(c: SqlClient, caller: ActingAccount) {
    const callerAccount = caller.accountId;
    const settings = await loadSettings(c);
    const ids = new Map<string, string>();
    const identities = new Map<string, string>();
    const all: TestAccount[] = [...ACCOUNTS, CURATED];
    const who = (key: string) => key === '$caller' ? callerAccount : need(ids.get(key), key);
    const actorOf = (key: string) => identities.get(key) ?? caller.identityId;

    // Places: reuse approved fine localities; add a clearly marked test place only where staging has none.
    const places = new Map<string, Row>();
    for (const [name, parent] of Object.entries(PLACES)) {
      const found = await c.query("SELECT id,name,parent_name,country_code FROM places WHERE status='approved' AND is_fine AND lower(name)=lower($1) ORDER BY (country_code='GH') DESC LIMIT 1", [name]);
      if (found.rows[0]) { places.set(name, found.rows[0]); continue; }
      const id = randomUUID();
      await c.query("INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status,source,source_id) VALUES($1,$2,$3,$3,'GH','locality',true,'approved',$4,$5)",
        [id, name, parent, PLACE_SOURCE, `test-${name.toLowerCase().replace(/\W+/g, '-')}`]);
      places.set(name, { id, name, parent_name: parent, country_code: 'GH' });
    }
    const place = (name: string) => need(places.get(name), name);

    for (const a of all) {
      const id = randomUUID();
      ids.set(a.key, id);
      await c.query(`INSERT INTO accounts(id,kind,display_name,plan,managed,managed_by,managed_import_key,handle,bio,organization_type,organization_business_category,organization_type_set_at,created_at)
        VALUES($1,$2,$3,$4,true,$5,$6,$7,$8,$9,$10,$11,now()-interval '60 days')`,
      [id, a.org ? 'organization' : 'personal', a.name, a.plan, caller.identityId, KEY_PREFIX + a.key, a.handle, a.bio, a.org ?? null, a.category ?? null, a.org ? new Date().toISOString() : null]);
      if (a.person) {
        const identity = randomUUID();
        identities.set(a.key, identity);
        await c.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)',
          [identity, TEST_ISSUER, `${a.key}-${identity}`, id, a.name, `${WAITLIST_PREFIX}${a.key}@example.com`]);
        await c.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [identity, id]);
        // No staff roles: the API's database login cannot write staff_roles (ops/migrate-and-grant.mjs).
      }
    }
    for (const [org, person, role] of MEMBERSHIPS) await c.query('INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,$3)', [need(identities.get(person), person), who(org), role]);

    // Plans: subscriptions in every state, with simulated invoices like the staging pay step.
    const day = 86400000, now = Date.now();
    for (const a of all) {
      const s = a.subscription;
      if (!s) continue;
      const months = s.interval === 'monthly' ? 1 : s.interval === 'quarterly' ? 3 : 12;
      const anchor = new Date(now - (s.status === 'active' ? 10 : s.status === 'grace' ? months * 30 + 3 : months * 30 + 25) * day);
      const paidThrough = new Date(anchor.getTime() + months * 30 * day);
      const amount = settings.plans.plans[s.plan].prices[s.interval];
      await c.query(`INSERT INTO account_subscriptions(account_id,plan,billing_interval,anchor_at,anniversary_day,paid_periods,paid_through,status,scheduled_plan,scheduled_interval,lapsed_at,cleanup_due_at)
        VALUES($1,$2,$3,$4,$5,1,$6,$7,$8,$9,$10,$11)`,
      [who(a.key), s.plan, s.interval, anchor.toISOString(), anchor.getUTCDate(), paidThrough.toISOString(), s.status, s.scheduled?.plan ?? null, s.scheduled?.interval ?? null,
        s.status === 'lapsed' ? new Date(now - 20 * day).toISOString() : null, s.status === 'lapsed' ? new Date(now + 10 * day).toISOString() : null]);
      const term = { plan: s.plan, interval: s.interval, anchor: anchor.getTime(), anniversaryDay: anchor.getUTCDate(), paidPeriods: 1, scheduledPlan: null, scheduledInterval: null };
      const invoice = async (kind: string, status: string, start: Date, paid: boolean) => c.query(
        `INSERT INTO billing_invoices(id,account_id,kind,plan,billing_interval,amount,currency,period_start,period_end,next_term,term_version,terms_version,status,payment_method,simulated,created_by,paid_at,note)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,null,$11,$12,$13,true,$14,$15,$16)`,
        [randomUUID(), who(a.key), kind, s.plan, s.interval, amount, settings.plans.currency, start.toISOString(), new Date(start.getTime() + months * 30 * day).toISOString(), JSON.stringify(term),
          settings.plans.termsVersion, status, paid ? 'Simulated (staging)' : null, actorOf(a.key), paid ? start.toISOString() : null, 'Test data (staging).']);
      await invoice('new', 'paid', anchor, true);
      if (s.status === 'grace') await invoice('renewal', 'awaiting_payment', paidThrough, false);
      if (s.status === 'lapsed') await invoice('renewal', 'void', paidThrough, false);
    }

    // Media: one row per use, each its own stored copy, so every post owns its files.
    const media = new Map<string, string>();
    const addMedia = async (owner: string, title: string, use: string, visibility: 'public' | 'private' | 'person' | 'link' = 'public') => {
      const id = randomUUID(), account = who(owner), kind = kindOf(title);
      await c.query(`INSERT INTO media_assets(id,account_id,kind,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at,visibility,link_token,source,source_recorded_by,created_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,1,now()+interval '7 days',$8,$9,'licensed',$10,now()-interval '30 days')`,
      [id, account, kind, title.slice(0, 200), `originals/${account}/${id}`, `incoming/${account}/${id}`, kind === 'image' ? 'image/jpeg' : kind === 'video' ? 'video/webm' : 'audio/ogg',
        visibility, visibility === 'link' ? newLinkToken() : null, caller.identityId]);
      media.set(`${owner}|${use}|${title}`, id);
      return id;
    };
    for (const a of all) {
      const portrait = await addMedia(a.key, a.portrait, 'portrait');
      await c.query('UPDATE accounts SET portrait_asset_id=$2 WHERE id=$1', [who(a.key), portrait]);
    }
    for (const item of LIBRARY) {
      const id = await addMedia(item.owner, item.file, 'library', item.visibility);
      for (const person of item.shareWith ?? []) await c.query('INSERT INTO media_shares(asset_id,account_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [id, who(person)]);
    }

    // Collections and posts.
    const collections = new Map<string, string>();
    const posts = new Map<string, string>();
    for (const p of POSTS) {
      const owner = all.find((a) => a.key === p.owner)!;
      const ckey = `${p.owner}:${p.collection}`;
      if (!collections.has(ckey)) {
        const id = randomUUID(), privacy = COLLECTION_PRIVACY[ckey];
        await c.query('INSERT INTO collections(id,account_id,name,visibility,link_token,created_at) VALUES($1,$2,$3,$4,$5,now()-interval \'40 days\')',
          [id, who(p.owner), p.collection, privacy?.visibility ?? 'public', privacy?.visibility === 'link' ? newLinkToken() : null]);
        for (const person of privacy?.shareWith ?? []) await c.query('INSERT INTO collection_shares(collection_id,account_id) VALUES($1,$2)', [id, who(person)]);
        collections.set(ckey, id);
      }
      const visual = [];
      for (const title of p.media) visual.push(await addMedia(p.owner, title, p.key));
      const narration = p.narration ? await addMedia(p.owner, p.narration, p.key + ':narration') : null;
      const id = randomUUID();
      posts.set(p.key, id);
      const at = new Date(now - p.daysAgo * day - 3600000 * (p.key.charCodeAt(2) % 9));
      await c.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,domain_id,place_id,caption,private_context,rights_confirmed_by,
          narration_asset_id,narration_visibility,status,hashtags,requested_published_at,visibility,link_token)
        VALUES($1,$2,$3,$4,$5,'hair',$6,$7,$8,$9,$10,$11,'processing',$12,$13,$14,$15)`,
      [id, who(p.owner), `${KEY_PREFIX}${p.key}`, fingerprint(p), collections.get(ckey), place(p.place ?? owner.place).id, p.caption, p.privateContext ?? '', actorOf(p.owner),
        narration, p.narrationPrivate ? 'private' : 'public', p.hashtags, at.toISOString(), p.visibility ?? 'public', p.visibility === 'link' ? newLinkToken() : null]);
      for (const [position, asset] of visual.entries())
        await c.query('INSERT INTO post_media(post_id,asset_id,position,description) VALUES($1,$2,$3,$4)', [id, asset, position, `${p.media[position].replace(/\.[a-z0-9]+$/i, '')} (test photo from Wikimedia Commons)`.slice(0, 500)]);
      for (const person of p.shareWith ?? []) await c.query('INSERT INTO post_shares(post_id,account_id) VALUES($1,$2)', [id, who(person)]);
    }
    const post = (key: string) => need(posts.get(key), key);

    // Studio drafts.
    for (const d of DRAFTS) {
      const assets = d.library.map((file) => need(media.get(`${d.owner}|library|${file}`), file));
      await c.query('INSERT INTO post_drafts(account_id,generation,version,caption,media_ids) VALUES($1,$2,1,$3,$4)', [who(d.owner), randomUUID(), d.caption, assets]);
    }

    // Products and services, their media, areas and post attachments.
    const offerings = new Map<string, Row>();
    for (const o of OFFERINGS) {
      const owner = all.find((a) => a.key === o.owner)!;
      const id = randomUUID(), home = place(owner.place);
      await c.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,status,archived_at,price_minor,price_currency,duration_minutes,home_visits,created_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now()-interval '25 days')`,
      [id, who(o.owner), KEY_PREFIX + o.key, fingerprint(o), o.kind, o.name, o.description, home.id, o.status ?? 'active', o.status === 'archived' ? new Date(now - 5 * day).toISOString() : null, o.price ? o.price * 100 : null, o.price ? 'GHS' : null, o.minutes ?? null, o.home ?? false]);
      for (const [position, file] of o.media.entries()) {
        const asset = [...media.entries()].find(([key]) => key.startsWith(`${o.owner}|`) && key.endsWith(`|${file}`))?.[1] ?? await addMedia(o.owner, file, o.key);
        await c.query("INSERT INTO offering_media(offering_id,asset_id,kind,position) VALUES($1,$2,'image',$3)", [id, asset, position]);
      }
      for (const area of o.areas ?? []) await c.query('INSERT INTO offering_areas(offering_id,place_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [id, place(area).id]);
      for (const p of o.attachTo ?? [])
        await c.query("INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind,status) VALUES($1,$2,$3,$4,'own','active')", [randomUUID(), post(p), id, who(o.owner)]);
      for (const t of o.thirdPartyOn ?? [])
        await c.query("INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind,status,relevance_note,reviewed_by,reviewed_at) VALUES($1,$2,$3,$4,'third_party_service',$5,$6,$7,$8)",
          [randomUUID(), post(t.post), id, who(o.owner), t.status, 'Same style, offered nearby.', t.status === 'active' ? caller.identityId : null, t.status === 'active' ? new Date().toISOString() : null]);
      offerings.set(o.key, { id, account: who(o.owner), kind: o.kind, name: o.name, description: o.description, owner: owner.name, place: home });
    }

    // Enquiries, their messages, message reports and reviews.
    for (const e of ENQUIRIES) {
      const o = need(offerings.get(e.offering), e.offering), id = randomUUID(), buyer = who(e.from);
      const snapshot = { id: o.id, accountId: o.account, owner: { id: o.account, displayName: o.owner }, kind: o.kind, name: o.name, description: o.description, version: 1,
        place: { id: o.place.id, name: o.place.name, parentName: o.place.parent_name, countryCode: o.place.country_code }, serviceAreas: [] };
      await c.query(`INSERT INTO enquiries(id,sender_account_id,recipient_account_id,client_request_id,request_fingerprint,offering_id,post_id,offering_snapshot,status,created_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,now()-interval '4 days')`, [id, buyer, o.account, KEY_PREFIX + e.key, fingerprint(e), o.id, e.post ? post(e.post) : null, JSON.stringify(snapshot), e.status]);
      for (const [index, [from, body]] of e.messages.entries()) {
        const message = randomUUID();
        await c.query("INSERT INTO enquiry_messages(id,enquiry_id,account_id,client_request_id,body,created_at) VALUES($1,$2,$3,$4,$5,now()-make_interval(hours => $6::int))",
          [message, id, from === 'buyer' ? buyer : o.account, `${KEY_PREFIX}${e.key}-${index}`, body, 90 - index * 6]);
        if (e.reportSellerMessages && from === 'seller')
          await c.query("INSERT INTO message_reports(id,message_id,account_id,reason,details,status) VALUES($1,$2,$3,'scam','Asked for money before answering. (test data)',$4)", [randomUUID(), message, buyer, index === 3 ? 'resolved' : 'pending']);
      }
      if (e.review)
        await c.query(`INSERT INTO offering_reviews(id,offering_id,seller_account_id,reviewer_account_id,basis,enquiry_id,rating,body,seller_reply,seller_replied_at) VALUES($1,$2,$3,$4,'enquiry',$5,$6,$7,$8,$9)`,
          [randomUUID(), o.id, o.account, buyer, id, e.review.rating, e.review.body, e.review.reply ?? null, e.review.reply ? new Date().toISOString() : null]);
    }

    // Comments (three levels), likes, saves, follows, blocks and reports.
    const spamComments: string[] = [];
    let commentCount = 0;
    const addComments = async (postKey: string, list: TestComment[], parent: string | null, depth: number) => {
      for (const item of list) {
        const id = randomUUID();
        await c.query(`INSERT INTO post_comments(id,post_id,account_id,client_request_id,parent_id,reply_to_id,depth,body,status,created_at)
          VALUES($1,$2,$3,$4,$5,$5,$6,$7,$8,now()-make_interval(mins => $9::int))`, [id, post(postKey), who(item.by), `${KEY_PREFIX}c${++commentCount}`, parent, depth, item.body, item.status ?? 'visible', 3000 - commentCount * 20]);
        if (item.by === 'quickdeals') spamComments.push(id);
        if (item.replies) await addComments(postKey, item.replies, id, Math.min(depth + 1, 3));
      }
    };
    for (const [postKey, list] of Object.entries(COMMENTS)) await addComments(postKey, list, null, 1);
    for (const [by, list] of LIKES) for (const p of list) await c.query('INSERT INTO post_likes(account_id,post_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [who(by), post(p)]);
    for (const [by, list] of SAVES) for (const p of list) await c.query('INSERT INTO post_saves(account_id,post_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [who(by), post(p)]);
    for (const [from, to] of FOLLOWS) await c.query('INSERT INTO account_follows(follower_account_id,followee_account_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [who(from), who(to)]);
    for (const [from, to] of BLOCKS) await c.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [who(from), who(to)]);
    for (const [index, [by, p, reason, status]] of POST_REPORTS.entries())
      await c.query(`INSERT INTO content_reports(id,account_id,post_id,client_request_id,reason,details,status,resolved_at,resolved_by,resolution_note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [randomUUID(), who(by), post(p), `${KEY_PREFIX}r${index}`, reason, 'Reported in test data.', status, ['resolved', 'dismissed'].includes(status) ? new Date().toISOString() : null,
          ['resolved', 'dismissed'].includes(status) ? caller.identityId : null, ['resolved', 'dismissed'].includes(status) ? 'Test data resolution.' : null]);
    for (const [by, target, reason, status] of PROFILE_REPORTS)
      await c.query("INSERT INTO member_reports(id,target_kind,target_id,account_id,reason,details,status,resolved_by,resolved_at) VALUES($1,'profile',$2,$3,$4,'Reported in test data.',$5,$6,$7)",
        [randomUUID(), who(target), who(by), reason, status, status === 'resolved' ? caller.identityId : null, status === 'resolved' ? new Date().toISOString() : null]);
    for (const [index, [by, status]] of COMMENT_REPORTERS.entries())
      await c.query("INSERT INTO member_reports(id,target_kind,target_id,account_id,reason,details,status,resolved_by,resolved_at) VALUES($1,'comment',$2,$3,'spam','Reported in test data.',$4,$5,$6)",
        [randomUUID(), spamComments[index % spamComments.length], who(by), status, status === 'resolved' ? caller.identityId : null, status === 'resolved' ? new Date().toISOString() : null]);

    // Featured members.
    for (const f of FEATURED) {
      const id = randomUUID();
      await c.query("INSERT INTO featured_members(id,account_id,post_id,extra_post_id,source,country_code,starts_at,ends_at,created_by) VALUES($1,$2,$3,$4,$5,'GH',now(),now()+make_interval(days => $6::int),$7)",
        [id, who(f.owner), post(f.post), f.extra ? post(f.extra) : null, f.source, f.days, f.source === 'staff' ? caller.identityId : actorOf(f.owner)]);
      if (f.source === 'member') {
        const plan = all.find((a) => a.key === f.owner)!.plan;
        await c.query('INSERT INTO featured_activations(id,account_id,post_id,feature_id,plan) VALUES($1,$2,$3,$4,$5)', [randomUUID(), who(f.owner), post(f.post), id, plan]);
      }
    }

    // Promote campaigns (simulated money), with a few impressions and charges on the running ones.
    for (const p of PROMOTIONS) {
      const id = randomUUID(), base = 15000, guaranteed = Math.floor(p.budget * 10000 / base);
      const owner = all.find((a) => a.key === p.owner)!;
      const offering = p.offering ? need(offerings.get(p.offering), p.offering) : null;
      const paid = ['active', 'in_review', 'ended', 'declined'].includes(p.status);
      await c.query(`INSERT INTO promotion_campaigns(id,payer_account_id,payer_identity_id,post_id,creator_account_id,beneficiary_account_id,beneficiary_offering_id,country,place_id,currency,
          budget_minor,base_micros,click_multiplier,enquiry_multiplier,guaranteed_impressions,delivery_days,attribution_hours,extensions_allowed,audience_viewers,audience_measured,status,simulated,
          paid_at,reviewed_by,reviewed_at,decision_reason,starts_at,ends_at,ended_at,settled_at,spent_micros,delivered_impressions,refund_minor,refund_status)
        VALUES($1,$2,$3,$4,$2,$5,$6,'GH',$7,'GHS',$8,$9,4,6,$10,7,24,1,40,true,$11,true,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
      [id, who(p.owner), actorOf(p.owner), post(p.post), offering ? offering.account : null, offering?.id ?? null, place(owner.place).id, p.budget, base, guaranteed, p.status,
        paid ? new Date(now - 3 * day).toISOString() : null,
        ['active', 'ended', 'declined'].includes(p.status) ? caller.identityId : null, ['active', 'ended', 'declined'].includes(p.status) ? new Date(now - 2 * day).toISOString() : null,
        p.status === 'declined' ? 'Test data: misleading claims in the post.' : null,
        ['active', 'ended'].includes(p.status) ? new Date(now - (p.status === 'ended' ? 12 : 2) * day).toISOString() : null,
        ['active', 'ended'].includes(p.status) ? new Date(now + (p.status === 'ended' ? -5 : 5) * day).toISOString() : null,
        p.status === 'ended' ? new Date(now - 5 * day).toISOString() : null, p.status === 'ended' ? new Date(now - 4 * day).toISOString() : null,
        p.status === 'ended' ? guaranteed * base : null, p.status === 'ended' ? guaranteed : null,
        p.status === 'declined' ? p.budget : null, p.status === 'declined' ? 'simulated' : 'none']);
      if (p.status === 'active') {
        for (const [index, viewer] of ['ama', 'kofi', 'nana'].entries()) {
          const impression = randomUUID();
          await c.query("INSERT INTO promotion_impressions(id,campaign_id,viewer_key,viewer_account_id,day,window_ends_at) VALUES($1,$2,$3,$4,current_date,now()+interval '24 hours')",
            [impression, id, `test-${viewer}`, who(viewer)]);
          await c.query("INSERT INTO promotion_ledger(id,campaign_id,impression_id,kind,amount_micros,idempotency_key) VALUES($1,$2,$3,'impression',$4,$5)", [randomUUID(), id, impression, base, `${KEY_PREFIX}${id}-${index}`]);
          if (index === 0) await c.query("INSERT INTO promotion_ledger(id,campaign_id,impression_id,kind,amount_micros,idempotency_key) VALUES($1,$2,$3,'click',$4,$5)", [randomUUID(), id, impression, base * 4, `${KEY_PREFIX}${id}-click`]);
        }
      }
    }

    // Shop bags, simulated orders and revenue events.
    for (const [owner, product, quantity] of BAGS) await c.query('INSERT INTO shop_bag_items(account_id,product_id,quantity) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [who(owner), product, quantity]);
    for (const o of ORDERS) {
      const total = o.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
      const paid = o.stage !== 'awaiting-payment';
      await c.query(`INSERT INTO shop_orders(id,account_id,stage,method,country,area,lines,goods_total,currency,simulated,goods_paid_at,delivery_quote,delivery_paid_at,refund_amount,note)
        VALUES($1,$2,$3,$4,'GH',$5,$6::jsonb,$7,'GHS',true,$8,$9,$10,$11,'Test data (staging).')`,
      [randomUUID(), who(o.owner), o.stage, o.method, o.area, JSON.stringify(o.lines), total, paid ? new Date(now - 3 * day).toISOString() : null,
        o.method === 'delivery' && paid ? 25 : null, o.method === 'delivery' && paid ? new Date(now - 2 * day).toISOString() : null, o.stage === 'refunded' ? total : null]);
    }
    for (const event of COMMERCE_EVENTS)
      await c.query("INSERT INTO commerce_events(id,kind,surface,product_ref,account_id,created_at) VALUES($1,$2,$3,$4,$5,now()-interval '1 day')", [randomUUID(), event.kind, event.surface, event.product, who(event.by)]);

    // Locality requests, deletion requests, invites and the waitlist.
    for (const r of PLACE_REQUESTS) {
      const id = randomUUID(), resolved = r.resolve ? place(r.resolve).id : null;
      await c.query("INSERT INTO place_requests(id,account_id,name,parent_name,country_code,status,resolved_place_id) VALUES($1,$2,$3,$4,'GH',$5,$6)", [id, who(r.by), r.name, r.parent, r.status, resolved]);
      if (resolved) await c.query("INSERT INTO place_reviews(id,request_id,place_id,reviewer_identity_id,evidence_note) VALUES($1,$2,$3,$4,'Test data: same area as an existing locality.')", [randomUUID(), id, resolved, caller.identityId]);
    }
    for (const d of DELETIONS)
      await c.query("INSERT INTO account_deletions(id,account_id,requested_by,requested_at,due_at,cancelled_at) VALUES($1,$2,$3,now()-interval '2 days',now()+interval '28 days',$4)",
        [randomUUID(), who(d.owner), identities.get(d.owner) ?? null, d.state === 'cancelled' ? new Date(now - day).toISOString() : null]);
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (const [index, invite] of INVITES.entries()) {
      const id = randomUUID(), code = Array.from(randomBytes(10), (b) => alphabet[b % alphabet.length]).join('');
      await c.query('INSERT INTO invite_codes(id,code,inviter_identity_id,used_by,used_at,revoked_at) VALUES($1,$2,$3,$4,$5,$6)',
        [id, code, need(identities.get(invite.inviter), invite.inviter), invite.usedBy ? identities.get(invite.usedBy) : null, invite.state === 'used' ? new Date(now - day).toISOString() : null,
          invite.state === 'revoked' ? new Date(now - day).toISOString() : null]);
      await c.query('INSERT INTO waitlist_entries(id,email,invite_code_id) VALUES($1,$2,$3)', [randomUUID(), `${WAITLIST_PREFIX}waitlist${index + 1}@example.com`, invite.state === 'unused' ? id : null]);
    }
    await c.query('INSERT INTO waitlist_entries(id,email) VALUES($1,$2)', [randomUUID(), `${WAITLIST_PREFIX}waitlist-new@example.com`]);

    for (const [index, n] of NOTIFICATIONS.entries())
      await c.query('INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id,read_at,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()-make_interval(hours => $9::int))',
        [randomUUID(), who(n.to), `${EVENT_PREFIX}${randomUUID()}`, n.kind, n.title, n.body, n.post ? post(n.post) : null, n.read ? new Date().toISOString() : null, index + 1]);

    // Rankings and keyword research (M-082): marked by the test topic and test staff identities.
    for (const r of RANKINGS) {
      const id = randomUUID(), by = need(identities.get(r.by), r.by);
      await c.query(`INSERT INTO ranking_lists(id,topic,audience,country_code,year,method,status,sources,methodology,withdrawn_reason,created_by,updated_by,published_at)
        VALUES($1,$2,$3,$4,$5,'external',$6,$7::jsonb,$8,$9,$10,$10,$11)`,
        [id, RANKING_TOPIC, r.audience, r.country, r.year, r.status, JSON.stringify([RANKING_SOURCE]), RANKING_METHOD, r.reason ?? null, by, r.status === 'draft' ? null : new Date(now - 3 * day).toISOString()]);
      for (const [index, style] of r.styles.entries())
        await c.query('INSERT INTO ranking_entries(list_id,position,style_name,evidence) VALUES($1,$2,$3,$4)', [id, index + 1, style, 'Test data: an invented position, not real research.']);
    }
    for (const b of KEYWORD_BATCHES) {
      const id = randomUUID();
      await c.query(`INSERT INTO keyword_batches(id,source,source_detail,country_code,locality,language,observed_on,row_count,recorded_by)
        VALUES($1,$2,'Test data: invented sample rows, not a real export.',$3,$4,'en',current_date,$5,$6)`, [id, b.source, b.country, b.locality ?? null, b.rows.length, need(identities.get(b.by), b.by)]);
      for (const [keyword, volume, trend, competition, cpc] of b.rows)
        await c.query('INSERT INTO keyword_records(batch_id,keyword,keyword_key,source,monthly_search_volume,trend_index,competition,cpc_usd) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          [id, keyword, keywordKey(keyword), b.source, volume, trend, competition, cpc]);
    }

    await c.query("INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,'test_data.loaded',$3::uuid,$4::jsonb)",
      [randomUUID(), caller.identityId, callerAccount, JSON.stringify({ accounts: all.length, posts: POSTS.length })]);
  }

  /** Phase two: store each pending file, let the worker publish, then apply moderation. */
  private async finish() {
    const pending = (await this.db.query<{ id: string; account_id: string; file_name: string; object_key: string }>(
      `SELECT m.id,m.account_id,m.file_name,m.object_key FROM media_assets m JOIN accounts a ON a.id=m.account_id
       WHERE a.managed_import_key LIKE $1 AND m.status='pending' ORDER BY m.file_name`, [KEY_PREFIX + '%'])).rows;
    const titles = [...new Set(pending.map((row) => row.file_name))];
    this.progress.filesTotal = pending.length;
    const sources = titles.length ? await this.source(titles) : new Map();
    for (const title of titles) {
      const rows = pending.filter((row) => row.file_name === title);
      try {
        const load = sources.get(title);
        if (!load) throw new Error(`${title} was not found on Wikimedia Commons.`);
        const file = await load();
        for (const row of rows) {
          await this.store.put(row.object_key, file.bytes, file.contentType);
          await this.db.transaction(async (client) => {
            const moved = await client.query(`UPDATE media_assets SET status='uploaded',byte_length=$2,content_type=$3,source_credit=$4,source_licence=$5,updated_at=now() WHERE id=$1 AND status='pending' RETURNING id`,
              [row.id, file.bytes.byteLength, file.contentType, file.credit, file.licence]);
            if (moved.rowCount) await client.query("INSERT INTO jobs(kind,payload) SELECT 'process-media',$1::jsonb WHERE NOT EXISTS(SELECT 1 FROM jobs WHERE kind='process-media' AND payload->>'assetId'=$2)", [JSON.stringify({ assetId: row.id }), row.id]);
          });
          this.progress.filesDone++;
        }
      } catch (error) {
        this.progress.problems.push(error instanceof Error ? error.message : String(error));
        await this.db.query("UPDATE media_assets SET status='failed',updated_at=now() WHERE id=ANY($1::uuid[]) AND status='pending'", [rows.map((row) => row.id)]);
        this.progress.filesDone += rows.length;
      }
    }

    // Posts go to the worker only now, so its 30-minute media wait starts after the files exist.
    this.progress.phase = 'publishing';
    await this.db.query(`WITH ready AS (
        UPDATE posts p SET created_at=now(),updated_at=now() FROM accounts a
        WHERE a.id=p.account_id AND a.managed_import_key LIKE $1 AND p.status='processing'
          AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.kind='publish-post' AND j.payload->>'postId'=p.id::text)
        RETURNING p.id)
      INSERT INTO jobs(kind,payload) SELECT 'publish-post',jsonb_build_object('postId',id::text) FROM ready`, [KEY_PREFIX + '%']);

    const deadline = Date.now() + this.waitMs;
    while (Date.now() < deadline) {
      const waiting = await this.db.query("SELECT count(*)::int AS n FROM posts p JOIN accounts a ON a.id=p.account_id WHERE a.managed_import_key LIKE $1 AND p.status='processing'", [KEY_PREFIX + '%']);
      if (!waiting.rows[0].n) break;
      await new Promise((resolve) => setTimeout(resolve, this.pollMs));
    }

    this.progress.phase = 'finishing';
    await this.db.transaction(async (c) => {
      for (const m of MODERATION) {
        const found = await c.query<{ id: string; account_id: string; status: string }>(
          "SELECT p.id,p.account_id,p.status FROM posts p JOIN accounts a ON a.id=p.account_id WHERE a.managed_import_key LIKE $1 AND p.client_request_id=$2 FOR UPDATE OF p", [KEY_PREFIX + '%', KEY_PREFIX + m.post]);
        const row = found.rows[0];
        if (!row || row.status !== 'published') continue;
        const next = m.action === 'hide' ? 'hidden' : m.action === 'return_to_draft' ? 'returned' : 'published';
        await c.query(`UPDATE posts SET status=$2,flagged_at=CASE WHEN $3 THEN now() ELSE flagged_at END,version=version+1,updated_at=now() WHERE id=$1`, [row.id, next, m.action === 'flag']);
        const actor = await c.query<{ managed_by: string }>('SELECT managed_by FROM accounts WHERE id=$1', [row.account_id]);
        await c.query("INSERT INTO moderation_actions(target_kind,target_id,target_account_id,action,reason,note,previous_status,new_status,actor_identity_id) VALUES('post',$1,$2,$3,$4,$5,'published',$6,$7)",
          [row.id, row.account_id, m.action, m.reason, m.note, next, actor.rows[0].managed_by]);
      }
      // The spam seller's listing is hidden as well.
      await c.query(`UPDATE content_offerings SET status='hidden',flagged_at=now(),updated_at=now() WHERE client_request_id=$2 AND account_id IN (SELECT id FROM accounts WHERE managed_import_key LIKE $1) AND status='active'`,
        [KEY_PREFIX + '%', KEY_PREFIX + 'o-quick-wigs']);
    });
    this.progress.phase = this.progress.problems.length ? 'failed' : 'done';
  }

  /** Deletes all test rows. Returns the storage keys to remove afterwards. */
  private async purge(c: SqlClient): Promise<string[]> {
    const ids = async (sql: string, params: unknown[]) => (await c.query<{ id: string }>(sql, params)).rows.map((row) => row.id);
    const T = await ids('SELECT id FROM accounts WHERE managed_import_key LIKE $1', [KEY_PREFIX + '%']);
    const I = await ids('SELECT id FROM identities WHERE issuer=$1', [TEST_ISSUER]);
    const P = await ids('SELECT id FROM posts WHERE account_id=ANY($1::uuid[])', [T]);
    const O = await ids('SELECT id FROM content_offerings WHERE account_id=ANY($1::uuid[])', [T]);
    const E = await ids('SELECT id FROM enquiries WHERE sender_account_id=ANY($1::uuid[]) OR recipient_account_id=ANY($1::uuid[]) OR offering_id=ANY($2::uuid[]) OR post_id=ANY($3::uuid[])', [T, O, P]);
    const A = await ids('SELECT id FROM media_assets WHERE account_id=ANY($1::uuid[])', [T]);
    const C = await ids('SELECT id FROM collections WHERE account_id=ANY($1::uuid[])', [T]);
    const K = await ids('SELECT id FROM promotion_campaigns WHERE payer_account_id=ANY($1::uuid[]) OR creator_account_id=ANY($1::uuid[]) OR beneficiary_account_id=ANY($1::uuid[]) OR post_id=ANY($2::uuid[]) OR beneficiary_offering_id=ANY($3::uuid[])', [T, P, O]);
    const M = await ids(`WITH RECURSIVE doomed AS (
        SELECT id FROM post_comments WHERE post_id=ANY($1::uuid[]) OR account_id=ANY($2::uuid[])
        UNION SELECT c.id FROM post_comments c JOIN doomed d ON c.parent_id=d.id OR c.reply_to_id=d.id)
      SELECT id FROM doomed`, [P, T]);
    const keys = (await c.query<{ object_key: string; upload_key: string; derivative_key: string | null; small_key: string | null }>(
      'SELECT object_key,upload_key,derivative_key,small_key FROM media_assets WHERE id=ANY($1::uuid[])', [A])).rows
      .flatMap((row) => [row.object_key, row.upload_key, row.derivative_key, row.small_key]).filter((key): key is string => Boolean(key));
    const run = (sql: string, params: unknown[] = []) => c.query(sql, params);

    // A staff session switched into a test account goes back to its own account.
    await run('UPDATE auth_sessions s SET active_account_id=i.account_id FROM identities i WHERE i.id=s.identity_id AND s.active_account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM auth_sessions WHERE identity_id=ANY($1::uuid[])', [I]);
    await run("DELETE FROM jobs WHERE status<>'running' AND (payload->>'assetId'=ANY($1::text[]) OR payload->>'postId'=ANY($2::text[]))", [A, P]);
    await run('DELETE FROM promotion_ledger WHERE campaign_id=ANY($1::uuid[]) OR enquiry_id=ANY($2::uuid[])', [K, E]);
    await run('DELETE FROM promotion_invalid_traffic WHERE campaign_id=ANY($1::uuid[])', [K]);
    await run('DELETE FROM promotion_impressions WHERE campaign_id=ANY($1::uuid[]) OR viewer_account_id=ANY($2::uuid[])', [K, T]);
    await run('DELETE FROM promotion_campaigns WHERE id=ANY($1::uuid[])', [K]);
    await run('DELETE FROM featured_appearances WHERE account_id=ANY($1::uuid[]) OR viewer_account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM featured_activations WHERE account_id=ANY($1::uuid[]) OR post_id=ANY($2::uuid[])', [T, P]);
    await run('DELETE FROM featured_members WHERE account_id=ANY($1::uuid[]) OR post_id=ANY($2::uuid[])', [T, P]);
    await run('UPDATE featured_members SET extra_post_id=NULL WHERE extra_post_id=ANY($1::uuid[])', [P]);
    await run('DELETE FROM message_reports WHERE account_id=ANY($1::uuid[]) OR message_id IN (SELECT id FROM enquiry_messages WHERE enquiry_id=ANY($2::uuid[]))', [T, E]);
    await run('DELETE FROM offering_reviews WHERE offering_id=ANY($1::uuid[]) OR reviewer_account_id=ANY($2::uuid[]) OR seller_account_id=ANY($2::uuid[]) OR enquiry_id=ANY($3::uuid[])', [O, T, E]);
    await run('DELETE FROM enquiry_messages WHERE enquiry_id=ANY($1::uuid[]) OR account_id=ANY($2::uuid[])', [E, T]);
    await run('DELETE FROM enquiries WHERE id=ANY($1::uuid[])', [E]);
    await run('DELETE FROM member_reports WHERE account_id=ANY($1::uuid[]) OR target_id=ANY($1::uuid[]) OR target_id=ANY($2::uuid[])', [T, M]);
    await run('DELETE FROM content_reports WHERE account_id=ANY($1::uuid[]) OR post_id=ANY($2::uuid[]) OR attachment_id IN (SELECT id FROM post_attachments WHERE post_id=ANY($2::uuid[]) OR offering_id=ANY($3::uuid[]))', [T, P, O]);
    await run('DELETE FROM moderation_actions WHERE target_account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM comment_mentions WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM post_comments WHERE id=ANY($1::uuid[])', [M]);
    await run('DELETE FROM post_attachments WHERE post_id=ANY($1::uuid[]) OR offering_id=ANY($2::uuid[]) OR provider_account_id=ANY($3::uuid[])', [P, O, T]);
    await run('DELETE FROM notifications WHERE account_id=ANY($1::uuid[]) OR post_id=ANY($2::uuid[]) OR event_key LIKE $3', [T, P, EVENT_PREFIX + '%']);
    await run('DELETE FROM post_reviews WHERE post_id=ANY($1::uuid[])', [P]);
    await run('DELETE FROM article_versions WHERE post_id=ANY($1::uuid[])', [P]);
    await run('DELETE FROM transcript_versions WHERE post_id=ANY($1::uuid[]) OR asset_id=ANY($2::uuid[])', [P, A]);
    await run('DELETE FROM article_runs WHERE post_id=ANY($1::uuid[])', [P]);
    await run('DELETE FROM post_likes WHERE post_id=ANY($1::uuid[]) OR account_id=ANY($2::uuid[])', [P, T]);
    await run('DELETE FROM post_saves WHERE post_id=ANY($1::uuid[]) OR account_id=ANY($2::uuid[])', [P, T]);
    await run('DELETE FROM post_shares WHERE post_id=ANY($1::uuid[]) OR account_id=ANY($2::uuid[])', [P, T]);
    await run('DELETE FROM collection_shares WHERE collection_id=ANY($1::uuid[]) OR account_id=ANY($2::uuid[])', [C, T]);
    await run('DELETE FROM media_shares WHERE asset_id=ANY($1::uuid[]) OR account_id=ANY($2::uuid[])', [A, T]);
    await run('DELETE FROM usage_events WHERE account_id=ANY($1::uuid[])', [T]);
    // commerce_events is append-only (M-074): the only change it allows is detaching the account.
    await run('UPDATE commerce_events SET account_id=NULL WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM shop_bag_items WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM shop_product_reviews WHERE reviewer_account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM shop_orders WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM billing_events WHERE invoice_id IN (SELECT id FROM billing_invoices WHERE account_id=ANY($1::uuid[]))', [T]);
    await run('DELETE FROM billing_invoices WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM account_subscriptions WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM account_deletions WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM post_drafts WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM place_reviews WHERE request_id IN (SELECT id FROM place_requests WHERE account_id=ANY($1::uuid[]))', [T]);
    await run('DELETE FROM place_requests WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM account_follows WHERE follower_account_id=ANY($1::uuid[]) OR followee_account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM account_follow_grace WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM account_blocks WHERE blocker_account_id=ANY($1::uuid[]) OR blocked_account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM push_sends WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM push_subscriptions WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM notification_settings WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM write_limit_counts WHERE account_id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM posts WHERE id=ANY($1::uuid[])', [P]);
    await run('DELETE FROM content_offerings WHERE id=ANY($1::uuid[])', [O]);
    await run('UPDATE accounts SET portrait_asset_id=NULL WHERE id=ANY($1::uuid[])', [T]);
    await run('DELETE FROM media_assets WHERE id=ANY($1::uuid[])', [A]);
    await run('DELETE FROM collections WHERE id=ANY($1::uuid[])', [C]);
    await run('DELETE FROM waitlist_entries WHERE email LIKE $1 OR invite_code_id IN (SELECT id FROM invite_codes WHERE inviter_identity_id=ANY($2::uuid[]) OR used_by=ANY($2::uuid[]))', [WAITLIST_PREFIX + '%', I]);
    await run('DELETE FROM invite_codes WHERE inviter_identity_id=ANY($1::uuid[]) OR used_by=ANY($1::uuid[])', [I]);
    await run('DELETE FROM ranking_lists WHERE topic=$1 OR created_by=ANY($2::uuid[]) OR updated_by=ANY($2::uuid[])', [RANKING_TOPIC, I]);
    await run('DELETE FROM keyword_batches WHERE recorded_by=ANY($1::uuid[])', [I]);
    await run('DELETE FROM account_memberships WHERE identity_id=ANY($1::uuid[]) OR account_id=ANY($2::uuid[])', [I, T]);
    await run('DELETE FROM identities WHERE id=ANY($1::uuid[])', [I]);
    await run('DELETE FROM accounts WHERE id=ANY($1::uuid[])', [T]);
    // Test places go too, unless something real has since used them.
    for (const place of await ids('SELECT id FROM places WHERE source=$1', [PLACE_SOURCE])) {
      await run('SAVEPOINT test_place');
      try { await run('DELETE FROM places WHERE id=$1', [place]); await run('RELEASE SAVEPOINT test_place'); }
      catch { await run('ROLLBACK TO SAVEPOINT test_place'); }
    }
    return keys;
  }
}

function need<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new BadRequestException(`Test data refers to ${name}, which is missing.`);
  return value;
}

export const TEST_AUDIO = AUDIO;
