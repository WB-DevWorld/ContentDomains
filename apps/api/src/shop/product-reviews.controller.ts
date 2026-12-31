import { Body, Controller, Delete, Get, HttpException, Param, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { ProductReviews } from './product-reviews.js';

// Reviews of shop products and comparing products (M-146). Reading is public; writing is for people who received the product.
@Controller()
export class ProductReviewsController {
  constructor(private readonly reviews: ProductReviews, private readonly auth: AuthService) {}

  @Get('shop/compare')
  compare(@Query('ids') ids?: string) { return this.reviews.compare(ids); }

  @Get('shop/products/:id/reviews')
  async list(@Req() request: Request, @Param('id') id: string) {
    const viewer = await this.auth.requireAccount(request).catch((error: unknown) => {
      if (error instanceof HttpException && [401, 403].includes(error.getStatus())) return null;
      throw error;
    });
    return this.reviews.list(id, viewer?.accountId);
  }

  @Put('shop/products/:id/review')
  async write(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.reviews.write(await this.auth.assertMutation(request), id, body); }

  // The list is read afterwards: if that fails, the review is gone all the same and the check stays used (M-219).
  @Delete('shop/products/:id/review')
  async remove(@Req() request: Request, @Param('id') id: string) {
    const accountId = await this.auth.withDeletionCheck(request, async actor => { await this.reviews.remove(actor, id); return actor.accountId; });
    return this.reviews.list(id, accountId);
  }
}
