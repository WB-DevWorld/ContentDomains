import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { seenFrom } from './sales-countries.js';
import { BillingService } from './billing.service.js';
import { networkCountry } from '../countries/country-settings.js';

// Plans and billing (M-052). Member routes act for the signed-in account; admin routes
// need the admin role and, for changes, a recent password (M-045).
@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService, private readonly auth: AuthService) {}

  /** M-129: prices in the visitor's currency when the network country is trusted. Varies by country, so not shared-cached. */
  @Get('plans')
  catalog(@Req() request: Request) { return this.billing.catalog(networkCountry(request)); }

  @Get('billing/me')
  async mine(@Req() request: Request) { return this.billing.mine(seenFrom(await this.auth.requireAccount(request), request)); }

  @Get('billing/use')
  async use(@Req() request: Request) { return this.billing.use(await this.auth.requireAccount(request)); }

  @Post('billing/quote')
  @HttpCode(200)
  async quote(@Req() request: Request, @Body() body: unknown) { return this.billing.quote(await this.auth.requireAccount(request), body); }

  @Post('billing/choose')
  @HttpCode(200)
  async choose(@Req() request: Request, @Body() body: unknown) { return this.billing.choose(seenFrom(await this.auth.assertMutation(request), request), body, true); }

  @Post('billing/extra-seats')
  @HttpCode(200)
  async buyExtraSeats(@Req() request: Request, @Body() body: unknown) { return this.billing.buyExtraSeats(seenFrom(await this.auth.assertMutation(request), request), body); }

  @Get('billing/invoices/:id')
  async invoice(@Req() request: Request, @Param('id') id: string) { return this.billing.invoice(await this.auth.requireAccount(request), id); }

  @Post('billing/invoices/:id/simulate')
  @HttpCode(200)
  async simulate(@Req() request: Request, @Param('id') id: string) { return this.billing.simulatePayment(await this.auth.assertMutation(request), id); }

  @Delete('billing/invoices/:id')
  async cancelInvoice(@Req() request: Request, @Param('id') id: string) { return this.billing.cancelInvoice(await this.auth.assertMutation(request), id); }

  /** WooCommerce order webhooks. The raw body is kept by main.ts for the signature check. */
  @Post('billing/woocommerce/webhook')
  @HttpCode(200)
  webhook(@Req() request: Request & { rawBody?: Buffer }) { return this.billing.webhook(request.rawBody ?? (Buffer.isBuffer(request.body) ? request.body : undefined), request.headers); }

  /** Paystack webhooks (M-119). The raw body is kept by main.ts for the HMAC-SHA512 check. */
  @Post('billing/paystack/webhook')
  @HttpCode(200)
  paystackWebhook(@Req() request: Request & { rawBody?: Buffer }) { return this.billing.paystackWebhook(request.rawBody ?? (Buffer.isBuffer(request.body) ? request.body : undefined), request.headers); }

  /**
   * Paystack sends the member back here with ?reference= (and trxref=). Matlao verifies the
   * transaction with Paystack itself, then sends the member to Membership. No sign-in needed:
   * the answer reveals nothing and only a verified payment changes anything.
   */
  @Get('billing/paystack/callback')
  async paystackReturn(@Query('reference') reference: unknown, @Query('trxref') trxref: unknown, @Res() res: Response) {
    const outcome = await this.billing.paystackReturn(typeof reference === 'string' ? reference : trxref);
    res.redirect(303, this.billing.returnUrl(outcome));
  }

  /** Medusa's signed messages about plan payments (M-150). The raw body is kept by main.ts for the signature check. */
  @Post('billing/medusa/webhook')
  @HttpCode(200)
  medusaWebhook(@Req() request: Request & { rawBody?: Buffer }) { return this.billing.medusaWebhook(request.rawBody ?? (Buffer.isBuffer(request.body) ? request.body : undefined), request.headers); }

  /** Paystack sends the member back here after a plan payment or wallet top-up through Medusa (M-150). Like Paystack's own return, it proves nothing. */
  @Get('billing/medusa/return')
  async medusaReturn(@Query('reference') reference: unknown, @Query('trxref') trxref: unknown, @Res() res: Response) {
    res.redirect(303, await this.billing.medusaReturnUrl(typeof reference === 'string' ? reference : trxref));
  }

  @Get('admin/billing')
  async adminView(@Req() request: Request) { return this.billing.adminView(await this.auth.requireFreshAccount(request)); }

  @Put('admin/billing/plans')
  async updatePlans(@Req() request: Request, @Body() body: unknown) { return this.billing.updatePlans(await this.auth.assertRecentPassword(request), body); }

  @Put('admin/billing/settings')
  async updateBilling(@Req() request: Request, @Body() body: unknown) { return this.billing.updateBilling(await this.auth.assertRecentPassword(request), body); }

  @Put('admin/billing/business')
  async updateBusiness(@Req() request: Request, @Body() body: unknown) { return this.billing.updateBusiness(await this.auth.assertRecentPassword(request), body); }

  @Post('admin/billing/invoices/:id/check')
  @HttpCode(200)
  async checkInvoice(@Req() request: Request, @Param('id') id: string) { return this.billing.checkInvoice(await this.auth.assertMutation(request), id); }

  @Post('admin/billing/invoices/:id/resolve')
  @HttpCode(200)
  async resolveInvoice(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.billing.resolveInvoice(await this.auth.assertRecentPassword(request), id, body); }
}
