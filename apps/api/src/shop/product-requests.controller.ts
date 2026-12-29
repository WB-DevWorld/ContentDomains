import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { ProductRequests } from './product-requests.js';

// Asking the shop for something it does not have (M-182): the member's own requests, what staff
// see and answer, and the list without names that the purchasing team reads.
@Controller()
export class ProductRequestsController {
  constructor(private readonly requests: ProductRequests, private readonly auth: AuthService) {}

  @Get('shop/requests')
  async mine(@Req() request: Request) { return this.requests.mine(await this.auth.requireAccount(request)); }

  @Post('shop/requests')
  @HttpCode(200)
  async ask(@Req() request: Request, @Body() body: unknown) { return this.requests.ask(await this.auth.assertMutation(request), body); }

  @Delete('shop/requests/:id')
  async withdraw(@Req() request: Request, @Param('id') id: string) { return this.requests.withdraw(await this.auth.assertMutation(request), id); }

  @Get('shop/demand')
  partnerDemand(@Req() request: Request) { return this.requests.partnerList(request.headers.authorization); }

  @Get('admin/shop/requests')
  async demand(@Req() request: Request) { return this.requests.demand(await this.auth.requireFreshAccount(request)); }

  @Post('admin/shop/requests')
  @HttpCode(200)
  async answer(@Req() request: Request, @Body() body: unknown) { return this.requests.answer(await this.auth.assertMutation(request), body); }

  @Post('admin/shop/requests/ordered')
  @HttpCode(200)
  async ordered(@Req() request: Request, @Body() body: unknown) { return this.requests.ordered(await this.auth.assertMutation(request), body); }

  @Post('admin/shop/requests/again')
  @HttpCode(200)
  async again(@Req() request: Request, @Body() body: unknown) { return this.requests.again(await this.auth.assertMutation(request), body); }
}
