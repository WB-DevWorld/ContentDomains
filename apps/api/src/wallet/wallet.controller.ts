import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { seenFrom } from '../billing/sales-countries.js';
import { WalletService } from './wallet.service.js';

// Matlao wallet (M-100). Member routes act for the signed-in account; admin routes need the
// admin role and, for changes, a recent password (M-045).
@Controller()
export class WalletController {
  constructor(private readonly wallet: WalletService, private readonly auth: AuthService) {}

  @Get('wallet')
  async view(@Req() request: Request) { return this.wallet.view(seenFrom(await this.auth.requireAccount(request), request)); }

  @Post('wallet/top-ups')
  @HttpCode(200)
  async topUp(@Req() request: Request, @Body() body: unknown) { return this.wallet.startTopUp(seenFrom(await this.auth.assertMutation(request), request), body); }

  @Get('wallet/top-ups/:id')
  async topUpOf(@Req() request: Request, @Param('id') id: string) { return this.wallet.topUpOf(await this.auth.requireAccount(request), id); }

  @Post('wallet/top-ups/:id/simulate')
  @HttpCode(200)
  async simulate(@Req() request: Request, @Param('id') id: string) { return this.wallet.simulateTopUp(await this.auth.assertMutation(request), id); }

  @Delete('wallet/top-ups/:id')
  async cancel(@Req() request: Request, @Param('id') id: string) { return this.wallet.cancelTopUp(await this.auth.assertMutation(request), id); }

  /** Paystack sends the member back here; Matlao verifies the reference itself, then redirects (M-142). */
  @Get('wallet/paystack/callback')
  async paystackReturn(@Query('reference') reference: unknown, @Query('trxref') trxref: unknown, @Res() res: Response) {
    const outcome = await this.wallet.paystackReturn(typeof reference === 'string' ? reference : trxref);
    res.redirect(303, this.wallet.returnUrl(outcome));
  }

  @Get('admin/wallet')
  async adminView(@Req() request: Request) { return this.wallet.adminView(await this.auth.requireFreshAccount(request)); }

  @Put('admin/wallet/settings')
  async settings(@Req() request: Request, @Body() body: unknown) { return this.wallet.updateSettings(await this.auth.assertRecentPassword(request), body); }

  @Post('admin/wallet/adjustments')
  @HttpCode(200)
  async adjust(@Req() request: Request, @Body() body: unknown) { return this.wallet.adjust(await this.auth.assertRecentPassword(request), body); }
}
