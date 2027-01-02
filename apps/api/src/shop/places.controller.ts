import { Body, Controller, Delete, HttpCode, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { ShopPlaces } from './places.js';

// Saved delivery addresses (M-243). They are read with the bag (GET /api/shop/bag), so no page asks for them
// separately. Each route acts for the signed-in account only.
@Controller()
export class ShopPlacesController {
  constructor(private readonly places: ShopPlaces, private readonly auth: AuthService) {}

  @Post('shop/places')
  @HttpCode(200)
  async add(@Req() request: Request, @Body() body: unknown) { return this.places.add(await this.auth.assertMutation(request), body); }

  @Put('shop/places/:id')
  async change(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.places.change(await this.auth.assertMutation(request), id, body); }

  @Delete('shop/places/:id')
  async remove(@Req() request: Request, @Param('id') id: string) { return this.places.remove(await this.auth.assertMutation(request), id); }
}
