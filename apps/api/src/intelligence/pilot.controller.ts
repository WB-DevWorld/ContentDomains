import { Body, Controller, Get, HttpCode, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { PilotService } from './pilot.service.js';

// Business pilot offer (M-135): one free month of Pro for the first 100 businesses.
@Controller()
export class PilotController {
  constructor(private readonly pilot: PilotService, private readonly auth: AuthService) {}

  @Get('billing/pilot')
  async mine(@Req() request: Request) { return this.pilot.mine(await this.auth.requireAccount(request)); }

  @Post('billing/pilot/claim')
  @HttpCode(200)
  async claim(@Req() request: Request, @Body() body: unknown) { return this.pilot.claim(await this.auth.assertMutation(request), body, true); }

  @Get('admin/pilot')
  async adminView(@Req() request: Request) { return this.pilot.adminView(await this.auth.requireFreshAccount(request)); }

  @Put('admin/pilot')
  async update(@Req() request: Request, @Body() body: unknown) { return this.pilot.updateSettings(await this.auth.assertRecentPassword(request), body); }
}
