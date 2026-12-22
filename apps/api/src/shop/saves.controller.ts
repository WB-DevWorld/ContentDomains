import { Body, Controller, Delete, Get, Param, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { ShopSaves } from './saves.js';

// Saved shop products with opt-in notices (M-145). Each route acts for the signed-in account.
@Controller()
export class ShopSavesController {
  constructor(private readonly saves: ShopSaves, private readonly auth: AuthService) {}

  @Get('shop/saves')
  async list(@Req() request: Request) { return this.saves.list(await this.auth.requireAccount(request)); }

  @Put('shop/saves/:productId')
  async save(@Req() request: Request, @Param('productId') productId: string, @Body() body: unknown) { return this.saves.save(await this.auth.assertMutation(request), productId, body); }

  @Delete('shop/saves/:productId')
  async remove(@Req() request: Request, @Param('productId') productId: string) { return this.saves.remove(await this.auth.assertMutation(request), productId); }
}
