import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { ShopService } from './shop.service.js';
import { CommerceEvents, surfaceOf } from '../commerce/commerce-events.js';
import { installSourceKey } from '../content/install.controller.js';
import { CountBudget } from '../content/install.service.js';
import { knownRobot } from '../content/known-robots.js';
import { clientAddress, trustCloudflareClientIp } from '../content/client-address.js';

/** Clicks an hour that one connection, or one member, can cost one store. More are counted, not charged (M-193). */
export const PAID_CLICKS_PER_SOURCE = 10;

// The official Matlao shop (M-057). The catalogue is public; the bag, checkout and
// orders act for the signed-in account; staff steps and settings need the admin role.
@Controller()
export class ShopController {
  private readonly paidClicks = new CountBudget(PAID_CLICKS_PER_SOURCE);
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
    // A robot following the link gets the page, but it is no visit: nothing is counted or charged.
    if (!accountId && knownRobot(agent)) return response.redirect(302, found.url);
    const visitorHash = this.events.salt.hash(clientAddress(request as any, trustCloudflareClientIp()), agent);
    if (this.events.budget.allow(installSourceKey(request))) {
      await this.events.record({ kind: 'store_outbound', surface: surfaceOf(src), product: id }, { accountId, visitorHash }).catch(() => false);
    }
    // M-117 addendum: the click is counted (and charged when the store pays per click); a store
    // that tracks sales gets the click id as ?matlao_click= so it can report the order.
    let url = found.url;
    const click = await this.shop.storeBilling.click({ storeKey: found.storeKey, productId: found.productId, priceMinor: found.priceMinor, accountId, visitorHash,
      chargeable: () => (!trustCloudflareClientIp() || this.paidClicks.allow(`${found.storeKey}|${installSourceKey(request)}`)) && (!accountId || this.paidClicks.allow(`${found.storeKey}|${accountId}`)) }).catch(() => null);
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
  product(@Param('id') id: string, @Query('currency') currency?: string) { return this.shop.product(id, currency); }

  /** M-229: a small copy of a product photo, or the way to the original. */
  @Get('shop/pictures/:id/:name')
  async picture(@Res() response: Response, @Param('id') id: string, @Param('name') name: string) {
    const found = await this.shop.picture(id, name);
    if (!found) throw new NotFoundException('This photo is not in the shop.');
    if ('original' in found) return response.set('Cache-Control', 'public, max-age=300').redirect(302, found.original);
    response.set({ 'Cache-Control': 'public, max-age=604800, stale-while-revalidate=2592000', 'Content-Type': 'image/webp' });
    return new Promise<void>((resolve, reject) => response.sendFile(found.file, { cacheControl: false, lastModified: false, dotfiles: 'allow' }, (error) => (error && !response.headersSent ? reject(new NotFoundException()) : resolve())));
  }

  @Get('shop/bag')
  async bag(@Req() request: Request) { return this.shop.bag(await this.auth.requireAccount(request)); }

  @Put('shop/bag/:productId')
  async setQuantity(@Req() request: Request, @Param('productId') productId: string, @Body() body: unknown) { return this.shop.setQuantity(await this.auth.assertMutation(request), productId, body); }

  /** M-144: adds to the bag, whatever number the page last saw. PUT sets a number. */
  @Post('shop/bag/:productId')
  @HttpCode(200)
  async addToBag(@Req() request: Request, @Param('productId') productId: string, @Body() body: unknown) { return this.shop.addToBag(await this.auth.assertMutation(request), productId, body); }

  /** M-151: delivery choices, prices and payment methods for the bag's items from one shop. */
  @Get('shop/checkout-options')
  async checkoutOptions(@Req() request: Request, @Query('seller') seller?: string) { return this.shop.checkoutOptions(await this.auth.requireAccount(request), seller); }

  /** M-151: manual MoMo. Where the payment stands, the one extension, and "I have made payment". */
  @Get('shop/orders/:id/momo')
  async momo(@Req() request: Request, @Param('id') id: string) { return this.shop.momo(await this.auth.requireAccount(request), id); }

  @Post('shop/orders/:id/momo/extend')
  @HttpCode(200)
  async extendMomo(@Req() request: Request, @Param('id') id: string) { return this.shop.extendMomo(await this.auth.assertMutation(request), id); }

  @Post('shop/orders/:id/momo/proof')
  @HttpCode(200)
  async momoProof(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.shop.sendMomoProof(await this.auth.assertMutation(request), id, body); }

  @Post('shop/checkout')
  @HttpCode(200)
  async checkout(@Req() request: Request, @Body() body: unknown) { return this.shop.checkout(await this.auth.assertMutation(request), body); }

  @Post('shop/orders/:id/steps')
  @HttpCode(200)
  async act(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.shop.act(await this.auth.assertMutation(request), id, body); }

  @Get('admin/shop')
  async adminView(@Req() request: Request) { return this.shop.adminView(await this.auth.requireFreshAccount(request)); }

  /** M-185: the list of orders and one order, each with what to do next. */
  @Get('admin/shop/orders')
  async adminOrders(@Req() request: Request, @Query('show') show?: string, @Query('find') find?: string) { return this.shop.adminOrders(await this.auth.requireFreshAccount(request), { show, find }); }

  @Get('admin/shop/orders/:id')
  async adminOrder(@Req() request: Request, @Param('id') id: string, @Query('show') show?: string) { return this.shop.adminOrder(await this.auth.requireFreshAccount(request), id, show); }

  /** M-130: shop hides. Staff list, add and lift them; upstream teams read the active list with a partner token. */
  @Get('admin/shop/hides')
  async adminHides(@Req() request: Request, @Query('all') all?: string) { return this.shop.adminHides(await this.auth.requireFreshAccount(request), all === '1'); }

  @Post('admin/shop/hides')
  @HttpCode(200)
  async addHide(@Req() request: Request, @Body() body: unknown) { return this.shop.addHide(await this.auth.assertMutation(request), body); }

  @Post('admin/shop/hides/:id/lift')
  @HttpCode(200)
  async liftHide(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.shop.liftHide(await this.auth.assertMutation(request), id, body); }

  @Get('shop/hides')
  partnerHides(@Req() request: Request) {
    const header = request.headers.authorization;
    return this.shop.partnerHides(typeof header === 'string' ? header : undefined);
  }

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
