import { Body, Controller, Delete, Get, Header, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { AccountDataService } from './account-data.js';

/** Download my data and delete my account (M-063). */
@Controller('me')
export class AccountDataController {
  constructor(private readonly data: AccountDataService, private readonly auth: AuthService) {}

  @Get('export')
  @Header('Content-Disposition', 'attachment; filename="matlao-data.json"')
  async export(@Req() request: Request) { return this.data.exportData(await this.auth.requireAccount(request)); }

  @Get('deletion')
  async deletion(@Req() request: Request) { return { deletion: await this.data.deletion(await this.auth.requireAccount(request)) }; }

  // Deleting needs the password entered recently, like deleting library files.
  @Post('deletion')
  async requestDeletion(@Req() request: Request, @Body() body: unknown) { return this.data.requestDeletion(await this.auth.assertRecentPassword(request), body); }

  @Delete('deletion')
  async cancelDeletion(@Req() request: Request) { return this.data.cancelDeletion(await this.auth.assertMutation(request)); }
}
