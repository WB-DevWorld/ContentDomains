import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { networkCountry } from '../countries/country-settings.js';
import { seenFrom } from '../billing/sales-countries.js';
import { IntelligenceService } from './intelligence.service.js';

// Data & Intelligence plans (M-135). The plans are public; buying and invoices act for the
// signed-in account; admin routes need the admin role and, for changes, a recent password.
@Controller()
export class IntelligenceController {
  constructor(private readonly intelligence: IntelligenceService, private readonly auth: AuthService) {}

  @Get('intelligence/plans')
  catalog(@Req() request: Request) { return this.intelligence.catalog(networkCountry(request)); }

  @Get('intelligence/me')
  async mine(@Req() request: Request) { return this.intelligence.mine(seenFrom(await this.auth.requireAccount(request), request)); }

  @Post('intelligence/quote')
  @HttpCode(200)
  async quote(@Req() request: Request, @Body() body: unknown) { return this.intelligence.quote(await this.auth.requireAccount(request), body); }

  @Post('intelligence/checkout')
  @HttpCode(200)
  async checkout(@Req() request: Request, @Body() body: unknown) { return this.intelligence.checkout(seenFrom(await this.auth.assertMutation(request), request), body, true); }

  @Get('intelligence/invoices/:id')
  async invoice(@Req() request: Request, @Param('id') id: string) { return this.intelligence.invoice(await this.auth.requireAccount(request), id); }

  @Post('intelligence/invoices/:id/simulate')
  @HttpCode(200)
  async simulate(@Req() request: Request, @Param('id') id: string) { return this.intelligence.simulatePayment(await this.auth.assertMutation(request), id); }

  @Delete('intelligence/invoices/:id')
  async cancel(@Req() request: Request, @Param('id') id: string) { return this.intelligence.cancelInvoice(await this.auth.assertMutation(request), id); }

  /** Paystack sends the buyer back here; Matlao verifies the reference itself, then redirects. */
  @Get('intelligence/paystack/callback')
  async paystackReturn(@Query('reference') reference: unknown, @Query('trxref') trxref: unknown, @Res() res: Response) {
    const outcome = await this.intelligence.paystackReturn(typeof reference === 'string' ? reference : trxref);
    res.redirect(303, this.intelligence.returnUrl(outcome));
  }

  @Get('admin/intelligence')
  async adminView(@Req() request: Request) { return this.intelligence.adminView(await this.auth.requireFreshAccount(request)); }

  @Put('admin/intelligence/settings')
  async update(@Req() request: Request, @Body() body: unknown) { return this.intelligence.updateSettings(await this.auth.assertRecentPassword(request), body); }

  @Post('admin/intelligence/invoices/:id/check')
  @HttpCode(200)
  async check(@Req() request: Request, @Param('id') id: string) { return this.intelligence.checkInvoice(await this.auth.assertMutation(request), id); }

  @Post('admin/intelligence/invoices/:id/resolve')
  @HttpCode(200)
  async resolve(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.intelligence.resolveInvoice(await this.auth.assertRecentPassword(request), id, body); }
}
