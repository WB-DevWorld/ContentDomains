import { Body, Controller, Get, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import { AuthService } from '../auth/auth.service.js';
import { InstallService } from './install.service.js';
import { knownRobot } from './known-robots.js';
import { addressGroup, clientAddress, trustCloudflareClientIp } from './client-address.js';

/** Hash of the visitor's address for the hourly budget, using the sign-in budget's trust rule. */
export function installSourceKey(request: Pick<Request, 'headers' | 'socket'>, env: NodeJS.ProcessEnv = process.env): string {
  const address = addressGroup(clientAddress(request as any, trustCloudflareClientIp(env)));
  return createHash('sha256').update(address).digest('hex').slice(0, 16);
}

@Controller()
export class InstallController {
  constructor(private readonly install: InstallService, private readonly auth: AuthService) {}

  /** Public: the app reads which parts of the install offer are switched on. */
  @Get('install/settings')
  async settings() { return { settings: await this.install.settings() }; }

  /** Public and anonymous: one install step. Only a hash of the address is held, in memory, for the budget. */
  @Post('install/events')
  async count(@Req() request: Request, @Body() body: unknown) {
    if (knownRobot(request.headers['user-agent'])) return { counted: false };
    return this.install.count(body, installSourceKey(request));
  }

  @Get('admin/install')
  async overview(@Req() request: Request, @Query('days') days?: string) { return this.install.overview(await this.auth.requireFreshAccount(request), days); }

  @Put('admin/install/settings')
  async updateSettings(@Req() request: Request, @Body() body: unknown) { return this.install.updateSettings(await this.auth.assertRecentPassword(request), body); }
}
