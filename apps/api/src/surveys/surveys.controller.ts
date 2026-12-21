import { Body, Controller, Get, HttpCode, HttpException, Param, Post, Put, Query, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { AnalyticsController } from '../analytics/analytics.controller.js';
import { AnalyticsEvents } from '../analytics/analytics-events.js';
import { installSourceKey } from '../content/install.controller.js';
import { CountBudget } from '../content/install.service.js';
import { SurveyService } from './surveys.js';
import { clientAddress, trustCloudflareClientIp } from '../content/client-address.js';

// Quick questions (M-134). Members and visitors answer; admins run the bank. Visitors are
// told apart by the same daily hash as analytics events (M-125), never by a stored id.
@Controller()
export class SurveyController {
  /** Answers per address and hour: generous for people, small for a script. */
  private readonly budget = new CountBudget(30);
  constructor(private readonly surveys: SurveyService, private readonly events: AnalyticsEvents, private readonly auth: AuthService) {}

  @Get('surveys/next')
  async next(@Req() request: Request, @Query('placement') placement?: string) {
    return this.surveys.next(await AnalyticsController.visitor(this.auth, this.events, request), placement);
  }

  @Post('surveys/answers')
  @HttpCode(200)
  async answer(@Req() request: Request, @Body() body: unknown) {
    if (!this.budget.allow(installSourceKey(request))) throw new HttpException({ message: 'Please wait a moment before answering again.', code: 'rate_limited' }, 429);
    // A signed-in member's answer is a write: it needs the page's CSRF token, so another site
    // cannot answer for them. Without a usable session it counts as a visitor's answer.
    let accountId: string | null = null;
    try { accountId = (await this.auth.assertMutation(request)).accountId; }
    catch (error) { if (!(error instanceof UnauthorizedException)) throw error; }
    const agent = typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : '';
    return this.surveys.answer(this.events.visitor(accountId, clientAddress(request as any, trustCloudflareClientIp()), agent), body);
  }

  @Get('surveys/results')
  results(@Query('page') page?: string) {
    return this.surveys.results(page);
  }

  @Get('surveys/settings')
  async settings(@Req() request: Request) {
    return this.surveys.settings(await this.auth.requireAccount(request));
  }

  @Put('surveys/settings')
  async updateSettings(@Req() request: Request, @Body() body: unknown) {
    return this.surveys.updateSettings(await this.auth.assertMutation(request), body);
  }

  @Get('admin/surveys')
  async adminList(@Req() request: Request) {
    return this.surveys.adminList(await this.auth.requireFreshAccount(request));
  }

  @Post('admin/surveys')
  async adminCreate(@Req() request: Request, @Body() body: unknown) {
    return this.surveys.adminCreate(await this.auth.assertMutation(request), body);
  }

  @Put('admin/surveys/:id')
  async adminUpdate(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.surveys.adminUpdate(await this.auth.assertMutation(request), id, body);
  }
}
