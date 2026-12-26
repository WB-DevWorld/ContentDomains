import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { DatabaseService } from '../database.js';
import { installSourceKey } from '../content/install.controller.js';
import { clientAddress, trustCloudflareClientIp } from '../content/client-address.js';
import { knownRobot } from '../content/known-robots.js';
import { loadShopSettings } from '../shop/shop-settings.js';
import { CommerceEvents, surfaceOf, type EventVisitor } from './commerce-events.js';
import { FlairocCatalog } from './flairoc.js';
import { RevenueService } from './revenue.js';

export const NOT_LISTED = 'This FLAIROC product is no longer listed on Matlao.';

// FLAIROC outbound clicks (M-073), browser-reported product events and the admin revenue
// report (M-074). Routes sit under the global /api prefix like every other controller.
@Controller()
export class CommerceController {
  constructor(
    private readonly db: DatabaseService,
    private readonly flairoc: FlairocCatalog,
    private readonly events: CommerceEvents,
    private readonly revenue: RevenueService,
    private readonly auth: AuthService,
  ) {}

  /** The signed-in account when there is one; guests and any sign-in problem count as a guest, a known robot as nobody. */
  private async visitor(request: Request): Promise<EventVisitor> {
    let accountId: string | null = null;
    try { accountId = (await this.auth.requireAccount(request)).accountId; } catch { accountId = null; }
    const address = clientAddress(request as any, trustCloudflareClientIp());
    const agent = typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : '';
    return { accountId, visitorHash: !accountId && knownRobot(agent) ? null : this.events.salt.hash(address, agent) };
  }

  /**
   * Counts the click and redirects to the exact stored FLAIROC address of a product that
   * is eligible now. Anything else gets a short 404; there is no way to name another URL.
   */
  @Get('out/flairoc/:id')
  async outbound(@Req() request: Request, @Res() response: Response, @Param('id') id: string, @Query('src') src?: string, @Query('market') market?: string) {
    const notListed = () => response.status(404).type('text/plain; charset=utf-8').send(NOT_LISTED);
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,60}$/.test(id)) return notListed();
    const country = typeof market === 'string' && /^[A-Z]{2}$/.test(market) ? market : null;
    const { settings } = await loadShopSettings(this.db);
    const product = await this.flairoc.eligible(settings, id, country);
    if (!product) return notListed();
    if (this.events.budget.allow(installSourceKey(request))) {
      await this.events.record({ kind: 'flairoc_outbound', surface: surfaceOf(src), product: `flairoc:${product.id}` }, await this.visitor(request));
    }
    return response.redirect(302, product.url);
  }

  /** Public: a product impression or view, from the shop, feed, Explore or a post. */
  @Post('commerce/events')
  @HttpCode(200)
  async event(@Req() request: Request, @Body() body: unknown) {
    return this.events.recordPublic(body, await this.visitor(request), installSourceKey(request));
  }

  @Get('admin/revenue')
  async report(@Req() request: Request, @Query('from') from?: string, @Query('to') to?: string) {
    return this.revenue.report(await this.auth.requireFreshAccount(request), from, to);
  }
}
