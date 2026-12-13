import { Body, Controller, Delete, Get, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { PushService } from './push.service.js';

@Controller()
export class PushController {
  constructor(private readonly push: PushService, private readonly auth: AuthService) {}

  @Get('push/key')
  async key() { return this.push.publicKey(); }

  @Post('push/subscriptions')
  async subscribe(@Req() request: Request, @Body() body: unknown) { return this.push.subscribe(await this.auth.assertMutation(request), body); }

  @Delete('push/subscriptions')
  async unsubscribe(@Req() request: Request, @Body() body: unknown) { return this.push.unsubscribe(await this.auth.assertMutation(request), body); }

  @Get('notification-settings')
  async settings(@Req() request: Request) { return this.push.settings(await this.auth.requireAccount(request)); }

  @Get('admin/notifications')
  async rules(@Req() request: Request) { return this.push.rules(await this.auth.requireFreshAccount(request)); }

  @Put('admin/notifications')
  async updateRules(@Req() request: Request, @Body() body: unknown) { return this.push.updateRules(await this.auth.assertRecentPassword(request), body); }

  @Put('notification-settings')
  async updateSettings(@Req() request: Request, @Body() body: unknown) { return this.push.updateSettings(await this.auth.assertMutation(request), body); }
}
