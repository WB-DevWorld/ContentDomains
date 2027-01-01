import { Body, Controller, Get, Param, Patch, Post, Req, UseFilters } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { ContentValidationFilter } from './content.controller.js';
import { TranscriptService } from './transcripts.js';

/** The words of a voice note, for the person who spoke them (M-233). */
@Controller()
@UseFilters(new ContentValidationFilter())
export class TranscriptController {
  constructor(private readonly transcripts: TranscriptService, private readonly auth: AuthService) {}

  @Get('posts/:id/transcript')
  async read(@Req() request: Request, @Param('id') id: string) {
    return this.transcripts.read(await this.auth.requireAccount(request), id);
  }

  @Patch('posts/:id/transcript')
  async correct(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.transcripts.correct(await this.auth.assertMutation(request), id, body);
  }

  @Post('posts/:id/article/rewrite')
  async rewriteArticle(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.transcripts.rewriteArticle(await this.auth.assertMutation(request), id, body);
  }

  @Get('media/:id/transcript')
  async heard(@Req() request: Request, @Param('id') id: string) {
    return this.transcripts.heard(await this.auth.requireAccount(request), id);
  }

  @Post('media/:id/transcript')
  async listen(@Req() request: Request, @Param('id') id: string) {
    return this.transcripts.listen(await this.auth.assertMutation(request), id);
  }
}
