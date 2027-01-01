import { Body, Controller, Get, HttpCode, HttpException, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { seenFrom } from '../billing/sales-countries.js';
import { searchContext } from '../content/content.controller.js';
import { PromotionService } from './promotion.service.js';

// Promote (M-058). Member routes act for the signed-in account; the two measurement beacons
// accept signed-out viewers too, because the signed slot token, not the session, is their
// authority. Staff routes need a review or admin role; settings need a recent password.
@Controller()
export class PromotionController {
  constructor(private readonly promotions: PromotionService, private readonly auth: AuthService) {}

  @Get('promotions/me')
  async mine(@Req() request: Request) { return this.promotions.mine(seenFrom(await this.auth.requireAccount(request), request)); }

  @Put('promotions/permission')
  async permission(@Req() request: Request, @Body() body: unknown) { return this.promotions.setPermission(await this.auth.assertMutation(request), body); }

  @Get('promotions/posts/:postId')
  async postOptions(@Req() request: Request, @Param('postId') postId: string) { return this.promotions.postOptions(await this.auth.requireAccount(request), postId); }

  @Post('promotions/bundle/quote')
  @HttpCode(200)
  async bundleQuote(@Req() request: Request, @Body() body: unknown) { return this.promotions.bundleQuote(seenFrom(await this.auth.requireAccount(request), request), body); }

  @Post('promotions/bundle/wallet')
  @HttpCode(200)
  async bundleWallet(@Req() request: Request, @Body() body: unknown) { return this.promotions.payBundleFromWallet(seenFrom(await this.auth.assertMutation(request), request), body); }

  @Post('promotions/bundle/checkout')
  @HttpCode(200)
  async bundleCheckout(@Req() request: Request, @Body() body: unknown) { return this.promotions.buyBundle(seenFrom(await this.auth.assertMutation(request), request), body, 'checkout'); }

  @Post('promotions/bundle/:id/simulate')
  @HttpCode(200)
  async bundleSimulate(@Req() request: Request, @Param('id') id: string) { return this.promotions.simulateBundle(await this.auth.assertMutation(request), id); }

  // Before promotions/:id, which would read "ideas" as an id.
  @Get('promotions/ideas')
  async ideas(@Req() request: Request) { return this.promotions.audienceIdeas(await this.auth.requireAccount(request)); }

  @Put('promotions/:id/audience')
  async changeAudience(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.promotions.changeAudience(await this.auth.assertMutation(request), id, body); }

  @Post('promotions/quote')
  @HttpCode(200)
  async quote(@Req() request: Request, @Body() body: unknown) { return this.promotions.quote(seenFrom(await this.auth.requireAccount(request), request), body); }

  @Post('promotions')
  async create(@Req() request: Request, @Body() body: unknown) { return this.promotions.create(await this.auth.assertMutation(request), body); }

  @Get('promotions/:id')
  async campaign(@Req() request: Request, @Param('id') id: string) { return this.promotions.campaign(await this.auth.requireAccount(request), id); }

  @Post('promotions/:id/checkout')
  @HttpCode(200)
  async checkout(@Req() request: Request, @Param('id') id: string) { return this.promotions.checkout(seenFrom(await this.auth.assertMutation(request), request), id); }

  @Post('promotions/:id/wallet')
  @HttpCode(200)
  async payFromWallet(@Req() request: Request, @Param('id') id: string) { return this.promotions.payFromWallet(seenFrom(await this.auth.assertMutation(request), request), id); }

  @Post('promotions/:id/credit')
  @HttpCode(200)
  async payFromCredit(@Req() request: Request, @Param('id') id: string) { return this.promotions.payFromCredit(seenFrom(await this.auth.assertMutation(request), request), id); }

  @Post('promotions/:id/simulate')
  @HttpCode(200)
  async simulate(@Req() request: Request, @Param('id') id: string) { return this.promotions.simulatePayment(await this.auth.assertMutation(request), id); }

  @Post('promotions/:id/cancel')
  @HttpCode(200)
  async cancel(@Req() request: Request, @Param('id') id: string) { return this.promotions.cancel(await this.auth.assertMutation(request), id); }

  @Post('promotions/:id/extend')
  @HttpCode(200)
  async extend(@Req() request: Request, @Param('id') id: string) { return this.promotions.extend(await this.auth.assertMutation(request), id); }

  @Post('promotion-events/impression')
  @HttpCode(200)
  async impression(@Req() request: Request, @Body() body: unknown) { return this.promotions.recordImpression({ accountId: await this.optionalAccount(request), context: searchContext(request) }, body); }

  @Post('promotion-events/click')
  @HttpCode(200)
  async click(@Req() request: Request, @Body() body: unknown) { return this.promotions.recordClick({ accountId: await this.optionalAccount(request), context: searchContext(request) }, body); }

  @Get('admin/promotions')
  async adminView(@Req() request: Request) { return this.promotions.adminView(await this.auth.requireFreshAccount(request)); }

  @Get('admin/promotions/:id/ledger')
  async ledger(@Req() request: Request, @Param('id') id: string) { return this.promotions.ledger(await this.auth.requireFreshAccount(request), id); }

  @Put('admin/promotions/settings')
  async updateSettings(@Req() request: Request, @Body() body: unknown) { return this.promotions.updateSettings(await this.auth.assertRecentPassword(request), body); }

  @Post('admin/promotions/:id/steps')
  @HttpCode(200)
  async staffAct(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.promotions.staffAct(await this.auth.assertMutation(request), id, body); }

  private async optionalAccount(request: Request): Promise<string | null> {
    try { return (await this.auth.requireAccount(request)).accountId; }
    catch (error) {
      if (error instanceof HttpException && [401, 403].includes(error.getStatus())) return null;
      throw error;
    }
  }
}
