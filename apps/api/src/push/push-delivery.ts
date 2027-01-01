/**
 * Sends push messages for new account notifications (M-061). Run by the worker.
 */
import { seal, unseal } from '../auth/auth.crypto.js';
import { settingsKey } from '../ai-secrets.js';
import { memberTimeZone } from '../countries/country-settings.js';
import { isShopNotice, SHOP_NOTICE, shopShownToAccount } from '../shop/shop-visibility.js';
import { digestFor, hiddenKinds, messageFor, plan, readPushRules, readPushSettings, startOfDay, type Pending, type PushMessage } from './push-policy.js';
import { identityFrom, newIdentityKeys, sendPush, type PushIdentity, type PushResult } from './web-push.js';

type Db = { query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount?: number | null }> };
const PURPOSE = 'push-identity';

/** The server's push identity, created on first use. Null when the server has no settings encryption key. */
export async function pushIdentity(db: Db, env: NodeJS.ProcessEnv = process.env, create = false): Promise<PushIdentity | null> {
  const key = settingsKey(env);
  if (!key) return null;
  let row = (await db.query<{ public_key: string; private_key_sealed: string; subject: string }>('SELECT public_key,private_key_sealed,subject FROM push_identity WHERE id=1')).rows[0];
  if (!row && create) {
    const keys = newIdentityKeys();
    let subject = 'https://matlao.com';
    try { const origin = new URL(env.APP_ORIGIN ?? ''); if (origin.protocol === 'https:') subject = origin.origin; } catch { /* keep the default */ }
    await db.query('INSERT INTO push_identity(id,public_key,private_key_sealed,subject) VALUES(1,$1,$2,$3) ON CONFLICT (id) DO NOTHING', [keys.publicKey, seal(keys.privateKeyPem, key, PURPOSE), subject]);
    row = (await db.query<{ public_key: string; private_key_sealed: string; subject: string }>('SELECT public_key,private_key_sealed,subject FROM push_identity WHERE id=1')).rows[0];
  }
  if (!row) return null;
  try { return identityFrom(row.public_key, unseal(row.private_key_sealed, key, PURPOSE), row.subject); }
  catch { return null; }
}

type Sender = (identity: PushIdentity, target: { endpoint: string; p256dh: string; auth: string }, message: unknown) => Promise<PushResult>;

async function deliver(db: Db, identity: PushIdentity, accountId: string, message: PushMessage & { unread: number }, send: Sender) {
  const targets = (await db.query<{ id: string; endpoint: string; p256dh: string; auth: string; failures: number }>('SELECT id,endpoint,p256dh,auth,failures FROM push_subscriptions WHERE account_id=$1', [accountId])).rows;
  let delivered = false;
  for (const target of targets) {
    const result = await send(identity, target, message);
    if (result === 'sent') { delivered = true; await db.query('UPDATE push_subscriptions SET failures=0,last_sent_at=now() WHERE id=$1', [target.id]); }
    else if (result === 'gone' || target.failures >= 4) await db.query('DELETE FROM push_subscriptions WHERE id=$1', [target.id]);
    else await db.query('UPDATE push_subscriptions SET failures=failures+1 WHERE id=$1', [target.id]);
  }
  if (delivered) await db.query('INSERT INTO push_sends(account_id) VALUES($1)', [accountId]);
  return delivered;
}

/** One pass: each member with pending notifications and at least one device. */
export async function deliverPushes(db: Db, options: { now?: Date; env?: NodeJS.ProcessEnv; send?: Sender } = {}) {
  const now = options.now ?? new Date();
  const send = options.send ?? sendPush;
  // Members with no device never get a backlog when they turn notifications on later.
  await db.query(`UPDATE notifications n SET push_state='skipped',pushed_at=now() WHERE n.push_state IS NULL
    AND NOT EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.account_id=n.account_id)`);
  const rules = readPushRules((await db.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='notifications'")).rows[0]?.value);
  // Admin switched device notifications off (M-086): nothing waits to be sent later.
  if (!rules.on) {
    await db.query("UPDATE notifications SET push_state='skipped',pushed_at=now() WHERE push_state IS NULL");
    return { accounts: 0 };
  }
  const identity = await pushIdentity(db, options.env);
  if (!identity) return { accounts: 0 };
  // A claim left behind by a worker that stopped mid-send goes back in the queue (M-071).
  await db.query("UPDATE notifications SET push_state=NULL,pushed_at=NULL WHERE push_state='held' AND pushed_at < now() - interval '10 minutes'");
  // Oldest waiting first, so accounts with held-back items (quiet hours, digests) never starve the rest.
  const accounts = (await db.query<{ account_id: string }>(
    'SELECT account_id FROM notifications WHERE push_state IS NULL GROUP BY account_id ORDER BY min(created_at) LIMIT 200')).rows;
  for (const { account_id: accountId } of accounts) {
    const pending = (await db.query<{ id: string; kind: string; title: string; body: string; post_id: string | null; event_key: string; created_at: Date | string }>(
      'SELECT id,kind,title,body,post_id,event_key,created_at FROM notifications WHERE account_id=$1 AND push_state IS NULL ORDER BY created_at LIMIT 100', [accountId])).rows
      .map((row): Pending => ({ id: row.id, kind: row.kind, title: row.title, body: row.body, postId: row.post_id, eventKey: row.event_key, createdAt: new Date(row.created_at) }));
    const settings = readPushSettings((await db.query<{ value: unknown }>('SELECT value FROM notification_settings WHERE account_id=$1', [accountId])).rows[0]?.value);
    const timeZone = memberTimeZone((await db.query<{ country: string | null; time_zone: string | null }>(
      // An organisation that says no country or time zone keeps the clock of the person whose device it reaches.
      `SELECT CASE WHEN own THEN a.country ELSE h.country END AS country, CASE WHEN own THEN a.time_zone ELSE h.time_zone END AS time_zone
       FROM (SELECT *,(country IS NOT NULL OR time_zone IS NOT NULL) AS own FROM accounts WHERE id=$1) a LEFT JOIN LATERAL (
         SELECT p.country,p.time_zone FROM push_subscriptions s JOIN identities i ON i.id=s.identity_id JOIN accounts p ON p.id=i.account_id
         WHERE s.account_id=a.id ORDER BY s.created_at DESC LIMIT 1) h ON true`, [accountId])).rows[0]);
    const sentToday = Number((await db.query<{ n: string }>('SELECT count(*)::text AS n FROM push_sends WHERE account_id=$1 AND sent_at>=$2', [accountId, startOfDay(now, timeZone)])).rows[0]?.n ?? 0);
    // M-218: no news of the Shop to somebody it is hidden from. It stays in Activity for when the Shop is back.
    const shop = await shopShownToAccount(db, accountId);
    const held = shop ? [] : pending.filter(item => isShopNotice(item.kind, item.eventKey)).map(item => item.id);
    const decided = plan(pending.filter(item => !held.includes(item.id)), settings, now, sentToday, rules, timeZone);
    decided.skip.push(...held);
    if (decided.skip.length) await db.query("UPDATE notifications SET push_state='skipped',pushed_at=now() WHERE id=ANY($1::uuid[]) AND push_state IS NULL", [decided.skip]);
    const unread = Number((await db.query<{ n: string }>('SELECT count(*)::text AS n FROM notifications WHERE account_id=$1 AND read_at IS NULL AND NOT (kind = ANY($2::text[]))' + (shop ? '' : ` AND NOT ${SHOP_NOTICE}`), [accountId, hiddenKinds(settings)])).rows[0]?.n ?? 0);
    for (const [items, state, message] of [[decided.send, 'sent', decided.send.length ? messageFor(decided.send) : null], [decided.digest, 'digest', decided.digest.length ? digestFor(decided.digest) : null]] as const) {
      if (!message) continue;
      // Claim first, so a second worker never sends the same message.
      const claimed = await db.query("UPDATE notifications SET push_state='held',pushed_at=now() WHERE id=ANY($1::uuid[]) AND push_state IS NULL RETURNING id", [items.map(item => item.id)]);
      if (!claimed.rows.length) continue;
      const delivered = await deliver(db, identity, accountId, { ...message, unread }, send);
      await db.query('UPDATE notifications SET push_state=$2,pushed_at=now() WHERE id=ANY($1::uuid[])', [claimed.rows.map((row: { id: string }) => row.id), delivered ? state : 'skipped']);
    }
  }
  return { accounts: accounts.length };
}

