import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { WalletService } from './wallet.service.js';

// Matlao wallet (M-100). Member routes act for the signed-in account; admin routes need the
// admin role and, for changes, a recent password (M-045).
@Controller()
export class WalletController {
  constructor(private readonly wallet: WalletService, private readonly auth: AuthService) {}

  @Get('wallet')
  async view(@Req() request: Request) { return this.wallet.view(await this.auth.requireAccount(request)); }

  @Post('wallet/top-ups')
  @HttpCode(200)
  async topUp(@Req() request: Request, @Body() body: unknown) { return this.wallet.startTopUp(await this.auth.assertMutation(request), body); }

  @Get('wallet/top-ups/:id')
  async topUpOf(@Req() request: Request, @Param('id') id: string) { return this.wallet.topUpOf(await this.auth.requireAccount(request), id); }

  @Post('wallet/top-ups/:id/simulate')
  @HttpCode(200)
  async simulate(@Req() request: Request, @Param('id') id: string) { return this.wallet.simulateTopUp(await this.auth.assertMutation(request), id); }

  @Delete('wallet/top-ups/:id')
  async cancel(@Req() request: Request, @Param('id') id: string) { return this.wallet.cancelTopUp(await this.auth.assertMutation(request), id); }

  @Get('admin/wallet')
  async adminView(@Req() request: Request) { return this.wallet.adminView(await this.auth.requireFreshAccount(request)); }

  @Put('admin/wallet/settings')
  async settings(@Req() request: Request, @Body() body: unknown) { return this.wallet.updateSettings(await this.auth.assertRecentPassword(request), body); }

  @Post('admin/wallet/adjustments')
  @HttpCode(200)
  async adjust(@Req() request: Request, @Body() body: unknown) { return this.wallet.adjust(await this.auth.assertRecentPassword(request), body); }
}
