import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { IntelReportsService } from './reports.service.js';

// Data & Intelligence reports (M-156). The list is public; reading one needs a plan; admin
// routes need the admin role and, to publish or take one back, a recent password.
@Controller()
export class IntelReportsController {
  constructor(private readonly reports: IntelReportsService, private readonly auth: AuthService) {}

  @Get('intelligence/reports')
  list() { return this.reports.list(); }

  @Get('intelligence/reports/:id')
  async read(@Req() request: Request, @Param('id') id: string) { return this.reports.read(await this.auth.requireAccount(request), id); }

  @Get('admin/intelligence/reports')
  async adminList(@Req() request: Request) { return this.reports.adminList(await this.auth.requireFreshAccount(request)); }

  @Post('admin/intelligence/reports')
  async start(@Req() request: Request, @Body() body: unknown) { return this.reports.start(await this.auth.assertMutation(request), body); }

  @Put('admin/intelligence/reports/:id')
  async save(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.reports.save(await this.auth.assertMutation(request), id, body); }

  @Post('admin/intelligence/reports/:id/publish')
  @HttpCode(200)
  async publish(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.reports.publish(await this.auth.assertRecentPassword(request), id, body); }

  @Post('admin/intelligence/reports/:id/withdraw')
  @HttpCode(200)
  async withdraw(@Req() request: Request, @Param('id') id: string) { return this.reports.withdraw(await this.auth.assertRecentPassword(request), id); }

  @Delete('admin/intelligence/reports/:id')
  async remove(@Req() request: Request, @Param('id') id: string) { return this.reports.remove(await this.auth.assertMutation(request), id); }
}
