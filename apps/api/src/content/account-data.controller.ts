import { Body, Controller, Delete, Get, Header, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { AccountDataService } from './account-data.js';

/** Download my data, delete my account (M-063) and deactivate it (M-100). */
@Controller('me')
export class AccountDataController {
  constructor(private readonly data: AccountDataService, private readonly auth: AuthService) {}

  @Get('export')
  @Header('Content-Disposition', 'attachment; filename="matlao-data.json"')
  async export(@Req() request: Request) { return this.data.exportData(await this.auth.requireAccount(request)); }

  @Get('deletion')
  async deletion(@Req() request: Request) { return this.data.accountState(await this.auth.requireAccount(request)); }

  // Closing the account always asks who it is, whatever the person chose for other deletions (M-219).
  @Post('deletion')
  async requestDeletion(@Req() request: Request, @Body() body: unknown) { return this.auth.withDeletionCheck(request, actor => this.data.requestDeletion(actor, body), true); }

  @Delete('deletion')
  async cancelDeletion(@Req() request: Request) { return this.data.cancelDeletion(await this.auth.assertMutation(request)); }

  // M-100: deactivation hides the account from the public and can be undone at any time.
  @Post('deactivation')
  async deactivate(@Req() request: Request) { return this.data.deactivate(await this.auth.assertMutation(request)); }

  // M-109: the name on receipts, asked at checkout instead of splitting the display name.
  @Get('billing-name')
  async billingName(@Req() request: Request) { return this.data.billingName(await this.auth.requireAccount(request)); }

  @Put('billing-name')
  async setBillingName(@Req() request: Request, @Body() body: unknown) { return this.data.setBillingName(await this.auth.assertMutation(request), body); }

  @Delete('deactivation')
  async reactivate(@Req() request: Request) { return this.data.reactivate(await this.auth.assertMutation(request)); }
}
