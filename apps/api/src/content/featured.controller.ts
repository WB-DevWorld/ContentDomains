import { Body, Controller, Get, HttpException, Param, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { FeaturedService } from './featured.service.js';

@Controller()
export class FeaturedController {
  constructor(private readonly featured: FeaturedService, private readonly auth: AuthService) {}

  @Get('featured')
  async list(@Req() request: Request, @Query() query: Record<string, unknown>) { return this.featured.list(query, await this.optionalAccount(request)); }

  @Post('featured/appearances')
  async record(@Req() request: Request, @Body() body: unknown) { return this.featured.record(await this.auth.assertMutation(request), body); }

  @Get('featured/me')
  async status(@Req() request: Request) { return this.featured.status(await this.auth.requireAccount(request)); }

  @Post('featured/activate')
  async activate(@Req() request: Request, @Body() body: unknown) { return this.featured.activate(await this.auth.assertMutation(request), body); }

  @Get('admin/featured')
  async staffList(@Req() request: Request) { return this.featured.staffList(await this.auth.requireFreshAccount(request)); }

  @Post('admin/featured')
  async staffFeature(@Req() request: Request, @Body() body: unknown) { return this.featured.staffFeature(await this.auth.assertMutation(request), body); }

  @Post('admin/featured/:id/end')
  async staffEnd(@Req() request: Request, @Param('id') id: string) { return this.featured.staffEnd(await this.auth.assertMutation(request), id); }

  @Put('admin/featured/settings')
  async updateSettings(@Req() request: Request, @Body() body: unknown) { return this.featured.updateSettings(await this.auth.assertRecentPassword(request), body); }

  private async optionalAccount(request: Request): Promise<string | undefined> {
    try { return (await this.auth.requireAccount(request)).accountId; }
    catch (error) {
      if (error instanceof HttpException && [401, 403].includes(error.getStatus())) return undefined;
      throw error;
    }
  }
}
