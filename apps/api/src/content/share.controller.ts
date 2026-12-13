import { Controller, Get, Param, UseFilters } from '@nestjs/common';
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
}
