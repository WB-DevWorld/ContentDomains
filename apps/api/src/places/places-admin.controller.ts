import { Body, Controller, Get, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { PlacesAdminService } from './places-admin.service.js';

/** Admin › Places (M-092). */
@Controller()
export class PlacesAdminController {
  constructor(private readonly places: PlacesAdminService, private readonly auth: AuthService) {}

  @Get('admin/places')
  async overview(@Req() request: Request) { return this.places.overview(await this.auth.requireFreshAccount(request)); }

  @Put('admin/places/settings')
  async settings(@Req() request: Request, @Body() body: unknown) { return this.places.saveSettings(await this.auth.assertMutation(request), body); }

  @Post('admin/places/imports')
  async request(@Req() request: Request) { return this.places.requestImport(await this.auth.assertMutation(request)); }

  @Post('admin/places/imports/:id/activate')
  async activate(@Req() request: Request, @Param('id') id: string) { return this.places.decide(await this.auth.assertMutation(request), id, 'activate'); }

  @Post('admin/places/imports/:id/discard')
  async discard(@Req() request: Request, @Param('id') id: string) { return this.places.decide(await this.auth.assertMutation(request), id, 'discard'); }

  @Post('admin/places/imports/:id/rollback')
  async rollback(@Req() request: Request, @Param('id') id: string) { return this.places.decide(await this.auth.assertMutation(request), id, 'rollback'); }
}
