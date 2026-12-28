import { Body, Controller, Get, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { installSourceKey } from '../content/install.controller.js';
import { clientAddress, trustCloudflareClientIp } from '../content/client-address.js';
import { AnalyticsEvents, type Visitor } from './analytics-events.js';
import { InsightsService } from './insights.js';
import { SearchToVisitService } from './search-to-visit.js';

// Analytics (M-125): the browser view beacon, a member's own insights and the admin
// insights page. Routes sit under the global /api prefix.
@Controller()
export class AnalyticsController {
  constructor(private readonly events: AnalyticsEvents, private readonly insights: InsightsService, private readonly path: SearchToVisitService, private readonly auth: AuthService) {}

  /** The signed-in account when there is one; guests and any sign-in problem count as a guest. */
  static async visitor(auth: AuthService, events: AnalyticsEvents, request: Request): Promise<Visitor> {
    let accountId: string | null = null;
    try { accountId = (await auth.requireAccount(request)).accountId; } catch { accountId = null; }
    const agent = typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : '';
    return events.visitor(accountId, clientAddress(request as any, trustCloudflareClientIp()), agent);
  }

  /** Public: post and profile views, up to 20 in one request. */
  @Post('events')
  @HttpCode(200)
  async record(@Req() request: Request, @Body() body: unknown) {
    return this.events.recordBrowser(body, await AnalyticsController.visitor(this.auth, this.events, request), installSourceKey(request));
  }

  @Get('insights')
  async mine(@Req() request: Request, @Query('days') days?: string) {
    return this.insights.member(await this.auth.requireAccount(request), days);
  }

  @Get('admin/insights/tiers')
  async tiers(@Req() request: Request) {
    return this.insights.adminTiers(await this.auth.requireFreshAccount(request));
  }

  @Put('admin/insights/tiers')
  async updateTiers(@Req() request: Request, @Body() body: unknown) {
    return this.insights.updateTiers(await this.auth.assertRecentPassword(request), body);
  }

  @Get('admin/insights')
  async admin(@Req() request: Request, @Query('days') days?: string) {
    return this.insights.admin(await this.auth.requireFreshAccount(request), days);
  }

  @Get('admin/search-to-visit')
  async searchToVisit(@Req() request: Request) {
    return this.path.report(await this.auth.requireFreshAccount(request));
  }
}
