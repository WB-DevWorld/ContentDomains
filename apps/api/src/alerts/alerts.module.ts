import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, Module, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import { AuthModule } from '../auth/auth.module.js';
import { AuthService, type AccountContext } from '../auth/auth.service.js';
import { DatabaseService, type SqlClient } from '../database.js';
import { mailerReady } from '../mailer.js';
import { alertWebhookUrl } from '../observability.js';
import { CHANNELS_KEY, loadChannels, parseChannels, whoIsTold } from './channels.js';
import { partName, signal, type Signal } from './watch.js';

type Actor = Pick<AccountContext, 'identityId' | 'accountId'>;

/** Admin › Alerts (M-172): what is wrong, what each part last said, who is told, and a test. */
@Injectable()
export class AlertsService {
  constructor(private readonly db: DatabaseService, private readonly env: NodeJS.ProcessEnv = process.env) {}

  private async requireAdmin(client: SqlClient, actor: Actor) {
    const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [actor.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
  }

  async overview(actor: Actor) {
    await this.requireAdmin(this.db, actor);
    const webhook = alertWebhookUrl(this.env.MATLAO_ALERT_WEBHOOK_URL ?? '');
    const [faults, signals, channels, told] = await Promise.all([
      this.db.query<{ key: string; message: string; opened_at: string; told_at: string | null; closed_at: string | null }>(
        'SELECT key,message,opened_at,told_at,closed_at FROM ops_faults ORDER BY closed_at IS NOT NULL,opened_at DESC LIMIT 50'),
      this.db.query<Signal>("SELECT * FROM ops_signals WHERE name NOT IN('watch','test') ORDER BY name"),
      loadChannels(this.db),
      whoIsTold(this.db, webhook),
    ]);
    return {
      faults: faults.rows.map((row) => ({ key: row.key, message: row.message, since: row.opened_at, toldAt: row.told_at, overAt: row.closed_at })),
      parts: signals.rows.map((row) => ({ name: row.name, label: partName(row.name), state: row.state, detail: row.detail, heardAt: row.heard_at, okAt: row.ok_at })),
      channels, emailReady: mailerReady(this.env), webhook: webhook !== null,
      // How many admins are told at their own address, because nobody is named yet.
      admins: channels.emails.length || channels.phoneTopic ? 0 : told.emails.length,
    };
  }

  async setChannels(actor: Actor, body: unknown) {
    const next = parseChannels(body);
    if (typeof next === 'string') throw new BadRequestException(next);
    await this.db.transaction(async (client) => {
      await this.requireAdmin(client, actor);
      await client.query(`INSERT INTO platform_settings(key,value) VALUES($1,$2::jsonb)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=platform_settings.version+1,updated_at=now()`, [CHANNELS_KEY, JSON.stringify(next)]);
      // How many, not who: the record of staff actions is kept for good.
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), actor.identityId, actor.accountId, 'admin.alert_channels', null, JSON.stringify({ emails: next.emails.length, phone: next.phoneTopic !== null })]);
    });
    return { channels: next };
  }

  /** Goes the whole way a real failure goes, so it proves the watch and the channels together. */
  async test(actor: Actor) {
    await this.requireAdmin(this.db, actor);
    const webhook = alertWebhookUrl(this.env.MATLAO_ALERT_WEBHOOK_URL ?? '');
    const channels = await whoIsTold(this.db, webhook);
    if (!channels.emails.length && !channels.phoneTopic && !webhook) throw new ConflictException('Save an email address or a phone topic first.');
    await signal(this.db, 'test', 'failed');
    return { started: true };
  }
}

@Controller()
export class AlertsController {
  constructor(private readonly alerts: AlertsService, private readonly auth: AuthService) {}

  @Get('admin/alerts')
  async overview(@Req() request: Request) { return this.alerts.overview(await this.auth.requireFreshAccount(request)); }

  @Put('admin/alerts/channels')
  async setChannels(@Req() request: Request, @Body() body: unknown) { return this.alerts.setChannels(await this.auth.assertRecentPassword(request), body); }

  @Post('admin/alerts/test')
  @HttpCode(202)
  async test(@Req() request: Request) { return this.alerts.test(await this.auth.assertMutation(request)); }
}

@Module({
  imports: [AuthModule],
  controllers: [AlertsController],
  providers: [{ provide: AlertsService, inject: [DatabaseService], useFactory: (db: DatabaseService) => new AlertsService(db) }],
})
export class AlertsModule {}
