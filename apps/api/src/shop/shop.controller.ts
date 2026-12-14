import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { ShopService } from './shop.service.js';
import { CommerceEvents, surfaceOf } from '../commerce/commerce-events.js';
import { installSourceKey } from '../content/install.controller.js';
import { clientAddress, trustCloudflareClientIp } from '../content/client-address.js';

// The official Matlao shop (M-057). The catalogue is public; the bag, checkout and
// orders act for the signed-in account; staff steps and settings need the admin role.
@Controller()
export class ShopController {
  constructor(private readonly shop: ShopService, private readonly auth: AuthService, private readonly events: CommerceEvents) {}

  /**
   * M-117: "Buy" on a product of a store connected in redirect mode. Counts the click and
   * redirects to that product's stored page; anything else gets a short 404.
   */
  @Get('out/store/:id')
  async outbound(@Req() request: Request, @Res() response: Response, @Param('id') id: string, @Query('src') src?: string) {
    const found = await this.shop.outbound(id);
    if (!found) return response.status(404).type('text/plain; charset=utf-8').send('This product is no longer listed on Matlao.');
    let accountId: string | null = null;
    try { accountId = (await this.auth.requireAccount(request)).accountId; } catch { accountId = null; }
    const agent = typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : '';
    const visitorHash = this.events.salt.hash(clientAddress(request as any, trustCloudflareClientIp()), agent);
    if (this.events.budget.allow(installSourceKey(request))) {
      await this.events.record({ kind: 'store_outbound', surface: surfaceOf(src), product: id }, { accountId, visitorHash }).catch(() => false);
    }
    // M-117 addendum: the click is counted (and charged when the store pays per click); a store
    // that tracks sales gets the click id as ?matlao_click= so it can report the order.
    let url = found.url;
    const click = await this.shop.storeBilling.click({ storeKey: found.storeKey, productId: found.productId, priceMinor: found.priceMinor, accountId, visitorHash }).catch(() => null);
    if (click?.tracked) { const next = new URL(url); next.searchParams.set('matlao_click', click.clickId); url = next.toString(); }
    return response.redirect(302, url);
  }

  /** M-117 addendum: a store reports a sale or refund from a Matlao click (its own tracking token). */
  @Post('shop/stores/:key/conversions')
  @HttpCode(200)
  conversion(@Req() request: Request, @Param('key') key: string, @Body() body: unknown) {
    const header = request.headers.authorization;
    return this.shop.storeBilling.conversion(key, typeof header === 'string' ? header : undefined, body);
  }

  /** M-075: optional q, category, sort, stock and source; none gives the plain catalogue. */
  @Get('shop')
  catalog(@Query() query: Record<string, unknown>) { return this.shop.discover(query ?? {}); }

  @Get('shop/products/:id')
  product(@Param('id') id: string) { return this.shop.product(id); }

  @Get('shop/bag')
  async bag(@Req() request: Request) { return this.shop.bag(await this.auth.requireAccount(request)); }

  @Put('shop/bag/:productId')
  async setQuantity(@Req() request: Request, @Param('productId') productId: string, @Body() body: unknown) { return this.shop.setQuantity(await this.auth.assertMutation(request), productId, body); }

  @Post('shop/checkout')
  @HttpCode(200)
  async checkout(@Req() request: Request, @Body() body: unknown) { return this.shop.checkout(await this.auth.assertMutation(request), body); }

  @Post('shop/orders/:id/steps')
  @HttpCode(200)
  async act(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.shop.act(await this.auth.assertMutation(request), id, body); }

  @Get('admin/shop')
  async adminView(@Req() request: Request) { return this.shop.adminView(await this.auth.requireFreshAccount(request)); }

  @Get('admin/shop/stores')
  async adminStores(@Req() request: Request) { return this.shop.adminStores(await this.auth.requireFreshAccount(request)); }

  @Put('admin/shop/stores/:key')
  async saveStoreTerms(@Req() request: Request, @Param('key') key: string, @Body() body: unknown) { return this.shop.saveStoreTerms(await this.auth.assertRecentPassword(request), key, body); }

  @Post('admin/shop/stores/:key/steps')
  @HttpCode(200)
  async storeStep(@Req() request: Request, @Param('key') key: string, @Body() body: unknown) { return this.shop.storeStep(await this.auth.assertMutation(request), key, body); }

  @Put('admin/shop/settings')
  async updateSettings(@Req() request: Request, @Body() body: unknown) { return this.shop.updateSettings(await this.auth.assertRecentPassword(request), body); }

  @Post('admin/shop/orders/:id/steps')
  @HttpCode(200)
  async staffAct(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.shop.act(await this.auth.assertMutation(request), id, body, true); }
}
