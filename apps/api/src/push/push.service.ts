import { BadRequestException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import { pushIdentity } from './push-delivery.js';
import { parsePushRules, parsePushSettings, readPushRules, readPushSettings } from './push-policy.js';
import { allowedEndpoint } from './web-push.js';
import { enforceWriteLimit, type WriteActor } from '../content/write-limits.js';

type Account = { accountId: string };
type Staff = { accountId: string; identityId: string };

/** Members turn notifications on per device and choose which groups to receive (M-061). */
@Injectable()
export class PushService {
  constructor(private readonly db: DatabaseService) {}

  async publicKey() {
    const identity = await pushIdentity(this.db, process.env, true);
    if (!identity) throw new ServiceUnavailableException('Notifications are not available on this server yet.');
    return { publicKey: identity.publicKey };
  }

  async subscribe(account: WriteActor, value: unknown) {
    const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const keys = body.keys && typeof body.keys === 'object' ? body.keys as Record<string, unknown> : {};
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
    const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh : '';
    const auth = typeof keys.auth === 'string' ? keys.auth : '';
    if (!allowedEndpoint(endpoint)) throw new BadRequestException('This browser’s notification service is not supported.');
    if (!/^[A-Za-z0-9_-]{80,100}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,32}$/.test(auth) || Buffer.from(p256dh, 'base64url').length !== 65) throw new BadRequestException('The browser sent incomplete notification keys.');
    return this.db.transaction(async (client) => {
      await enforceWriteLimit(client, account, 'push_device');
      // One device belongs to whoever signed in on it last.
      await client.query(
        `INSERT INTO push_subscriptions(id,account_id,endpoint,p256dh,auth,identity_id) VALUES($1,$2,$3,$4,$5,$6)
         ON CONFLICT (endpoint) DO UPDATE SET account_id=excluded.account_id,identity_id=excluded.identity_id,p256dh=excluded.p256dh,auth=excluded.auth,failures=0`,
        [randomUUID(), account.accountId, endpoint, p256dh, auth, account.identityId]);
      const count = await client.query<{ n: string }>('SELECT count(*)::text AS n FROM push_subscriptions WHERE account_id=$1', [account.accountId]);
      if (Number(count.rows[0]?.n) > 10) {
        await client.query('DELETE FROM push_subscriptions WHERE id IN (SELECT id FROM push_subscriptions WHERE account_id=$1 ORDER BY created_at ASC LIMIT 1)', [account.accountId]);
      }
      return { subscribed: true as const };
    });
  }

  async unsubscribe(account: Account, value: unknown) {
    const endpoint = value && typeof value === 'object' && typeof (value as Record<string, unknown>).endpoint === 'string' ? (value as Record<string, string>).endpoint : '';
    if (!endpoint) throw new BadRequestException('Send the device to turn off.');
    await this.db.query('DELETE FROM push_subscriptions WHERE account_id=$1 AND endpoint=$2', [account.accountId, endpoint]);
    return { subscribed: false };
  }

  async settings(account: Account) {
    const row = (await this.db.query<{ value: unknown }>('SELECT value FROM notification_settings WHERE account_id=$1', [account.accountId])).rows[0];
    const endpoints = (await this.db.query<{ endpoint: string }>('SELECT endpoint FROM push_subscriptions WHERE account_id=$1', [account.accountId])).rows;
    const rules = await this.readRules(this.db);
    return { settings: readPushSettings(row?.value), devices: endpoints.length,
      // Fingerprints, so a browser can tell whether it is still one of them without the addresses being sent (M-146).
      deviceKeys: endpoints.map(device => createHash('sha256').update(device.endpoint).digest('hex')),
      rules: { on: rules.on, quietStart: rules.quietStart, quietEnd: rules.quietEnd, digestHour: rules.digestHour, dailyLimit: rules.dailyLimit } };
  }

  async updateSettings(account: Account, value: unknown) {
    let settings;
    try { settings = parsePushSettings(value); } catch (error) { throw new BadRequestException((error as Error).message); }
    await this.db.query(
      `INSERT INTO notification_settings(account_id,value,updated_at) VALUES($1,$2::jsonb,now())
       ON CONFLICT (account_id) DO UPDATE SET value=excluded.value,updated_at=now()`, [account.accountId, JSON.stringify(settings)]);
    return { settings };
  }

  /** Admin > Notifications (M-086): staff read the delivery rules; only admins change them. */
  async rules(account: Staff) {
    const role = await this.db.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role IN ('admin','moderator')", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao review role is required.');
    const devices = Number((await this.db.query<{ n: string }>('SELECT count(*)::text AS n FROM push_subscriptions')).rows[0]?.n ?? 0);
    const sent = Number((await this.db.query<{ n: string }>("SELECT count(*)::text AS n FROM push_sends WHERE sent_at > now() - interval '7 days'")).rows[0]?.n ?? 0);
    return { rules: await this.readRules(this.db), devices, sentLast7Days: sent };
  }

  async updateRules(account: Staff, value: unknown) {
    let rules;
    try { rules = parsePushRules(value); } catch (error) { throw new BadRequestException((error as Error).message); }
    return this.db.transaction(async (client) => {
      const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
      if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
      const before = await this.readRules(client);
      await client.query(
        `INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('notifications',$1::jsonb,$2,now())
         ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=now()`,
        [JSON.stringify(rules), account.identityId]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'admin.notification_rules', null, JSON.stringify({ before, after: rules })]);
      return { rules };
    });
  }

  private async readRules(client: Pick<DatabaseService, 'query'>) {
    return readPushRules((await client.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='notifications'")).rows[0]?.value);
  }
}
