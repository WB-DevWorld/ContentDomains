import { Controller, Get, Param, Query, UseFilters } from '@nestjs/common';
import { ContentValidationFilter } from './content.controller.js';
import { ShareService } from './share.service.js';

/** Public, anonymous link-preview reads (M-068). Never reads the session or a link key. */
@Controller('share')
@UseFilters(new ContentValidationFilter())
export class ShareController {
  constructor(private readonly share: ShareService) {}

  @Get('posts/:id')
  post(@Param('id') id: string) { return this.share.post(id); }

  @Get('accounts/:id')
  account(@Param('id') id: string) { return this.share.account(id); }

  // The site map (M-146): ids and dates of public posts and profiles, for the web server.
  @Get('sitemap')
  sitemap() { return this.share.sitemapCounts(); }

  @Get('sitemap/:kind')
  sitemapPage(@Param('kind') kind: string, @Query('page') page?: string) { return this.share.sitemapPage(kind, page); }
}
