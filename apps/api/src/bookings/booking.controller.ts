import { Body, Controller, Delete, Get, HttpCode, HttpException, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { BookingService } from './booking.service.js';

// Bookings (M-133). Member routes act for the signed-in account. Booking options and a
// seller's own link are public reads (no personal data). Staff routes need a review or
// admin role; settings need a recent password.
@Controller()
export class BookingController {
  constructor(private readonly bookings: BookingService, private readonly auth: AuthService) {}

  /** Booking fees for up to 50 services in one read: ?ids=a,b,c */
  @Get('bookings/options')
  options(@Query('ids') ids: unknown) { return this.bookings.options(ids); }

  @Get('bookings/link/:sellerId')
  link(@Param('sellerId') sellerId: string, @Query('key') key: unknown, @Query('offering') offering: unknown) { return this.bookings.sellerLink(sellerId, key, offering); }

  /** Booking on a stylist's page (M-202): fees and next free times of all their services in one read. Public. */
  @Get('bookings/sellers/:sellerId')
  async sellerPage(@Req() request: Request, @Param('sellerId') sellerId: string) {
    const viewer = await this.auth.requireAccount(request).catch((error: unknown) => {
      if (error instanceof HttpException && [401, 403].includes(error.getStatus())) return undefined;
      throw error;
    });
    return this.bookings.sellerPage(sellerId, viewer);
  }

  /** The seller's hours and, with startsAt, whether the service can be booked then or when it next can. */
  @Get('bookings/availability')
  async availability(@Req() request: Request, @Query('offeringId') offeringId: unknown, @Query('startsAt') startsAt: unknown) {
    return this.bookings.availability(await this.auth.requireAccount(request), offeringId, startsAt);
  }

  @Get('bookings/me')
  async mine(@Req() request: Request) { return this.bookings.mine(await this.auth.requireAccount(request)); }

  @Get('bookings/seller')
  async seller(@Req() request: Request) { return this.bookings.sellerView(await this.auth.requireAccount(request)); }

  @Get('bookings/payout/banks')
  async banks(@Req() request: Request) { await this.auth.requireAccount(request); return this.bookings.banks(); }

  @Put('bookings/payout')
  async setPayout(@Req() request: Request, @Body() body: unknown) { return this.bookings.setPayout(await this.auth.assertRecentPassword(request), body); }

  @Put('bookings/schedule')
  async setSchedule(@Req() request: Request, @Body() body: unknown) { return this.bookings.setSchedule(await this.auth.assertMutation(request), body); }

  @Delete('bookings/schedule')
  async removeSchedule(@Req() request: Request) { return this.bookings.removeSchedule(await this.auth.assertMutation(request)); }

  @Post('bookings/days-off')
  async addDayOff(@Req() request: Request, @Body() body: unknown) { return this.bookings.addDayOff(await this.auth.assertMutation(request), body); }

  @Delete('bookings/days-off/:id')
  async removeDayOff(@Req() request: Request, @Param('id') id: string) { return this.bookings.removeDayOff(await this.auth.assertMutation(request), id); }

  @Put('bookings/services/:offeringId')
  async setFees(@Req() request: Request, @Param('offeringId') offeringId: string, @Body() body: unknown) { return this.bookings.setFees(await this.auth.assertMutation(request), offeringId, body); }

  @Delete('bookings/services/:offeringId')
  async removeFees(@Req() request: Request, @Param('offeringId') offeringId: string) { return this.bookings.removeFees(await this.auth.assertMutation(request), offeringId); }

  @Post('bookings/owed/pay')
  @HttpCode(200)
  async payOwed(@Req() request: Request) { return this.bookings.payOwed(await this.auth.assertMutation(request)); }

  @Post('bookings')
  async create(@Req() request: Request, @Body() body: unknown) { return this.bookings.create(await this.auth.assertMutation(request), body); }

  @Post('bookings/:id/simulate')
  @HttpCode(200)
  async simulate(@Req() request: Request, @Param('id') id: string) { return this.bookings.simulatePayment(await this.auth.assertMutation(request), id); }

  @Post('bookings/:id/steps')
  @HttpCode(200)
  async act(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.bookings.act(await this.auth.assertMutation(request), id, body); }

  /** Moving a paid booking (M-200): is another time free, suggest it, and accept, decline or withdraw a suggestion. */
  @Get('bookings/:id/move')
  async moveCheck(@Req() request: Request, @Param('id') id: string, @Query('startsAt') startsAt: unknown) { return this.bookings.moveCheck(await this.auth.requireAccount(request), id, startsAt); }

  @Post('bookings/:id/move')
  @HttpCode(200)
  async suggestMove(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.bookings.suggestMove(await this.auth.assertMutation(request), id, body); }

  @Post('bookings/:id/move/:moveId')
  @HttpCode(200)
  async answerMove(@Req() request: Request, @Param('id') id: string, @Param('moveId') moveId: string, @Body() body: unknown) { return this.bookings.answerMove(await this.auth.assertMutation(request), id, moveId, body); }

  /** M-178: the client of a paid booking gets the seller's WhatsApp chat. */
  @Post('bookings/:id/whatsapp')
  @HttpCode(200)
  async whatsapp(@Req() request: Request, @Param('id') id: string) { return this.bookings.whatsapp(await this.auth.assertMutation(request), id); }

  /** Paystack sends the client back here with ?reference=. Verified with Paystack before anything changes. */
  @Get('bookings/paystack/callback')
  async paystackReturn(@Query('reference') reference: unknown, @Query('trxref') trxref: unknown, @Res() res: Response) {
    const result = await this.bookings.paystackReturn(typeof reference === 'string' ? reference : trxref);
    res.redirect(303, this.bookings.returnUrl(result));
  }

  @Get('admin/bookings')
  async adminView(@Req() request: Request) { return this.bookings.adminView(await this.auth.requireFreshAccount(request)); }

  @Put('admin/bookings/settings')
  async updateSettings(@Req() request: Request, @Body() body: unknown) { return this.bookings.updateSettings(await this.auth.assertRecentPassword(request), body); }

  @Post('admin/bookings/sellers/:sellerId/owed')
  async adjustOwed(@Req() request: Request, @Param('sellerId') sellerId: string, @Body() body: unknown) { return this.bookings.staffAdjustOwed(await this.auth.assertRecentPassword(request), sellerId, body); }

  @Post('admin/bookings/:id/steps')
  @HttpCode(200)
  async staffAct(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.bookings.staffAct(await this.auth.assertMutation(request), id, body); }
}
