import { Body, Controller, Get, HttpCode, HttpException, Param, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { seenFrom, type Buyer } from '../billing/sales-countries.js';
import { searchContext } from '../content/content.controller.js';
import { AdsService } from './ads.service.js';

// Matlao Ads sponsor spots (M-132). The spot read and its two beacons serve signed-out
// visitors too: the signed token, not the session, is the beacons' authority.
@Controller()
export class AdsController {
  constructor(private readonly ads: AdsService, private readonly auth: AuthService) {}

  @Get('ads/spot')
  async spot(@Req() request: Request, @Query() query: Record<string, unknown>) { return this.ads.spot({ accountId: await this.optionalAccount(request), context: searchContext(request) }, query); }

  @Post('ads/events/view')
  @HttpCode(200)
  async view(@Req() request: Request, @Body() body: unknown) { return this.ads.recordView({ accountId: await this.optionalAccount(request), context: searchContext(request) }, body); }

  @Post('ads/events/click')
  @HttpCode(200)
  async click(@Req() request: Request, @Body() body: unknown) { return this.ads.recordClick({ accountId: await this.optionalAccount(request), context: searchContext(request) }, body); }

  @Get('ads/catalogue')
  async catalogue(@Req() request: Request) { return this.ads.catalogue(seenFrom(await this.optionalBuyer(request), request)); }

  @Get('ads/sponsorships')
  async mine(@Req() request: Request) { return this.ads.mine(await this.auth.requireAccount(request)); }

  @Post('ads/sponsorships/quote')
  @HttpCode(200)
  async quote(@Req() request: Request, @Body() body: unknown) { return this.ads.quote(seenFrom(await this.auth.requireAccount(request), request), body); }

  @Post('ads/sponsorships')
  async book(@Req() request: Request, @Body() body: unknown) { return this.ads.book(seenFrom(await this.auth.assertMutation(request), request), body); }

  @Post('ads/sponsorships/:id/cancel')
  @HttpCode(200)
  async cancel(@Req() request: Request, @Param('id') id: string) { return this.ads.cancel(await this.auth.assertMutation(request), id); }

  @Get('admin/ads')
  async admin(@Req() request: Request) { return this.ads.adminView(await this.auth.requireFreshAccount(request)); }

  @Put('admin/ads/settings')
  async settings(@Req() request: Request, @Body() body: unknown) { return this.ads.updateSettings(await this.auth.assertRecentPassword(request), body); }

  @Put('admin/ads/spots/:key')
  async saveSpot(@Req() request: Request, @Param('key') key: string, @Body() body: unknown) { return this.ads.saveSpot(await this.auth.assertRecentPassword(request), key, body); }

  @Post('admin/ads/sponsorships/:id/steps')
  @HttpCode(200)
  async staffAct(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.ads.staffAct(await this.auth.assertMutation(request), id, body); }

  private async optionalAccount(request: Request): Promise<string | null> { return (await this.optionalBuyer(request)).accountId ?? null; }

  private async optionalBuyer(request: Request): Promise<Buyer> {
    try { return await this.auth.requireAccount(request); }
    catch (error) {
      if (error instanceof HttpException && [401, 403].includes(error.getStatus())) return {};
      throw error;
    }
  }
}
