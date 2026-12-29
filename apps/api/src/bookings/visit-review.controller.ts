import { Body, Controller, Get, Param, Put, Req, UseFilters } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { ContentValidationFilter } from '../content/content.controller.js';
import { VisitReviews } from './visit-reviews.js';

// The client's review of a visit (M-201). Only the client of the booking reads or writes it.
@Controller()
@UseFilters(new ContentValidationFilter())
export class VisitReviewController {
  constructor(private readonly visits: VisitReviews, private readonly auth: AuthService) {}

  @Get('bookings/:id/review')
  async view(@Req() request: Request, @Param('id') id: string) { return this.visits.view(await this.auth.requireAccount(request), id); }

  @Put('bookings/:id/review')
  async write(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.visits.write(await this.auth.assertMutation(request), id, body); }
}
