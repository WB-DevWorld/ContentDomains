import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { WriteLimitsService } from './write-limits.js';

// Admin > Limits (M-065): staff read the write limits; admins change them after a recent password check.
@Controller()
export class WriteLimitsController {
  constructor(private readonly limits: WriteLimitsService, private readonly auth: AuthService) {}

  @Get('admin/limits')
  async overview(@Req() request: Request) { return this.limits.overview(await this.auth.requireFreshAccount(request)); }

  @Put('admin/limits/settings')
  async updateSettings(@Req() request: Request, @Body() body: unknown) { return this.limits.updateSettings(await this.auth.assertRecentPassword(request), body); }
}
