import { Body, Controller, Get, HttpCode, HttpException, Param, Post, Put, Query, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService, type AccountContext } from '../auth/auth.service.js';
import { installSourceKey } from '../content/install.controller.js';
import { CountBudget } from '../content/install.service.js';
import { ContactService } from './contact.js';

// Contact Matlao (M-137). Anyone can write; staff answer from Admin > Contact.
@Controller()
export class ContactController {
  /** Messages per address and hour: plenty for a person, little for a script. */
  private readonly budget = new CountBudget(6);
  constructor(private readonly contact: ContactService, private readonly auth: AuthService) {}

  @Get('contact/topics')
  topics() { return this.contact.topics(); }

  @Post('contact')
  @HttpCode(201)
  async send(@Req() request: Request, @Body() body: unknown) {
    if (!this.budget.allow(installSourceKey(request))) throw new HttpException({ message: 'You have sent several messages in the last hour. Please wait a little before sending another.', code: 'rate_limited' }, 429);
    // A member's message is a write tied to their account, so it needs the page's CSRF token.
    // Without a usable session it is a visitor's message, answered by email.
    let account: AccountContext | null = null;
    try { account = await this.auth.assertMutation(request); }
    catch (error) { if (!(error instanceof UnauthorizedException)) throw error; }
    return this.contact.send(account, body);
  }

  @Get('contact/mine')
  async mine(@Req() request: Request) { return this.contact.mine(await this.auth.requireAccount(request)); }

  @Get('admin/contact')
  async inbox(@Req() request: Request, @Query('status') status?: string, @Query('sort') sort?: string, @Query('who') who?: string, @Query('offset') offset?: string) {
    return this.contact.inbox(await this.auth.requireFreshAccount(request), status, sort, who, offset);
  }

  @Put('admin/contact/:id')
  async handle(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.contact.handle(await this.auth.assertMutation(request), id, body);
  }
}
