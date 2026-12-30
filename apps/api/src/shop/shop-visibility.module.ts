import { Body, type CanActivate, ConflictException, Controller, type ExecutionContext, ForbiddenException, Get, Injectable, Module, NotFoundException, Put, Req } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuthService } from '../auth/auth.service.js';
import { COUNTRY_CODES, countryName, networkCountry } from '../countries/country-settings.js';
import { isShopRoute, loadShopVisibility, parseShopVisibility, shopShownIn, type ShopVisibility } from './shop-visibility.js';

type Acting = { identityId: string; accountId: string };

/** Tells the page, with every answer, whether this visitor has a Shop (M-218). The pages draw their menus from it. */
export const SHOP_HEADER = 'Matlao-Shop';
const HEADER_FRESH_MS = 5000;
const HEADER_WAIT_MS = 300;
/** A read without an answer for this long is lost, as when a connection dies silently. */
const HEADER_LOST_MS = 30_000;

/**
 * Puts the header on every API answer. The setting is read at most every few seconds per process;
 * the guard below reads it each time, so a shop address closes at once. A slow or absent database
 * holds nobody up: after a moment the answer goes on with the last known setting, or without the header.
 */
export function shopHeader(db: Pick<SqlClient, 'query'>, now: () => number = Date.now, waitMs = HEADER_WAIT_MS) {
  let last: ShopVisibility | null = null;
  let readAt: number | null = null;
  /** The read under way, ended early for those who wait. */
  let waiting: Promise<void> | null = null;
  let reading = 0;
  let reads = 0;
  const refresh = () => {
    const mine = reads += 1;
    reading = mine; readAt = now();
    const read = loadShopVisibility(db).then(({ settings }) => { if (mine === reads) last = settings; }, () => { /* Keep what was known; try again in a few seconds. */ })
      .finally(() => { if (mine === reads) { reading = 0; waiting = null; } });
    let timer: NodeJS.Timeout;
    const limit = new Promise<void>((resolve) => { timer = setTimeout(() => { if (mine === reads) waiting = null; resolve(); }, waitMs); });
    waiting = Promise.race([read, limit]).finally(() => clearTimeout(timer));
  };
  return async (request: Request, response: Response, next: NextFunction) => {
    if (readAt === null || now() - readAt > (reading ? HEADER_LOST_MS : HEADER_FRESH_MS)) refresh();
    if (waiting) await waiting;
    if (last) response.setHeader(SHOP_HEADER, shopShownIn(last, networkCountry(request)) ? 'on' : 'off');
    next();
  };
}

/** Every shop address answers "not found" where the Shop is hidden, for guests, members and staff alike (M-218). */
@Injectable()
export class ShopVisibilityGuard implements CanActivate {
  constructor(private readonly db: DatabaseService) {}
  async canActivate(context: ExecutionContext) {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<Request>();
    if (!isShopRoute(String(request.route?.path ?? ''))) return true;
    const { settings } = await loadShopVisibility(this.db);
    if (!shopShownIn(settings, networkCountry(request))) throw new NotFoundException('This page is not available.');
    return true;
  }
}

/** Admin › Shop › Availability (M-218): the master switch and one switch for each country. */
@Injectable()
export class ShopVisibilityService {
  constructor(private readonly db: DatabaseService) {}

  async shown(country: string | null) { return { shop: shopShownIn((await loadShopVisibility(this.db)).settings, country) }; }

  async admin(account: Acting, country: string | null) {
    await requireAdmin(this.db, account);
    const [{ settings, updatedAt }, members, open] = await Promise.all([
      loadShopVisibility(this.db),
      this.db.query<{ country: string; members: number }>("SELECT country, count(*)::int AS members FROM accounts WHERE kind='personal' AND country IS NOT NULL GROUP BY country LIMIT 300"),
      this.db.query<{ orders: number }>("SELECT count(*)::int AS orders FROM shop_orders WHERE stage NOT IN ('dispatched','collected','refunded','cancelled')"),
    ]);
    const counted = new Map(members.rows.map((row) => [row.country, row.members]));
    return {
      settings, updatedAt,
      countries: COUNTRY_CODES.map((code) => ({ code, name: countryName(code), members: counted.get(code) ?? 0 })).sort((a, b) => a.name.localeCompare(b.name, 'en')),
      /** Orders that are not finished: their buyers cannot open them while the Shop is hidden from them. */
      openOrders: open.rows[0]?.orders ?? 0,
      /** The country this admin is seen in, so they can tell whether it is recognised. */
      seenIn: country ? { code: country, name: countryName(country) } : null,
    };
  }

  async save(account: Acting, value: unknown) {
    const next = parseShopVisibility(value);
    const loaded = (value as { updatedAt?: unknown }).updatedAt ?? null;
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      // One at a time, also for the very first save, when there is no row to lock.
      await client.query("SELECT pg_advisory_xact_lock(hashtext('matlao:shop_visibility'))");
      const row = (await client.query<{ value: unknown; updated_at: Date | string }>("SELECT value,updated_at FROM commercial_settings WHERE key='shop_visibility'")).rows[0];
      const current = row ? new Date(row.updated_at).toISOString() : null;
      if (loaded !== current) throw new ConflictException('Somebody else changed this since you opened the page. Reload it, then make your change again.');
      const saved = (await client.query<{ updated_at: Date | string }>(
        `INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('shop_visibility',$1::jsonb,$2,clock_timestamp())
         ON CONFLICT (key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=excluded.updated_at RETURNING updated_at`,
        [JSON.stringify(next), account.identityId])).rows[0]!;
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'admin.shop_visibility', null, JSON.stringify({ before: row?.value ?? null, after: next })]);
      return { settings: next, updatedAt: new Date(saved.updated_at).toISOString() };
    });
  }
}

async function requireAdmin(client: Pick<SqlClient, 'query'>, account: Acting) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}

@Controller()
export class ShopVisibilityController {
  constructor(private readonly visibility: ShopVisibilityService, private readonly auth: AuthService) {}

  /** For the web server, which asks before it opens a shop page. */
  @Get('availability')
  shown(@Req() request: Request) { return this.visibility.shown(networkCountry(request)); }

  @Get('admin/shop/availability')
  async admin(@Req() request: Request) { return this.visibility.admin(await this.auth.requireFreshAccount(request), networkCountry(request)); }

  @Put('admin/shop/availability')
  async save(@Req() request: Request, @Body() body: unknown) { return this.visibility.save(await this.auth.assertRecentPassword(request), body); }
}

@Module({
  imports: [AuthModule],
  controllers: [ShopVisibilityController],
  providers: [ShopVisibilityService, { provide: APP_GUARD, inject: [DatabaseService], useFactory: (db: DatabaseService) => new ShopVisibilityGuard(db) }],
})
export class ShopVisibilityModule {}
