import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { ResearchService } from './research.service.js';
import { searchContext } from '../content/content.controller.js';

/** Keyword research records and hairstyle rankings (M-034). */
@Controller()
export class ResearchController {
  constructor(private readonly research: ResearchService, private readonly auth: AuthService) {}

  @Get('admin/keywords')
  async keywords(@Req() request: Request, @Query() query: Record<string, unknown>) { return this.research.keywords(await this.auth.requireFreshAccount(request), query); }

  @Get('admin/keywords/ai-writer')
  async writerKeywords(@Req() request: Request, @Query() query: Record<string, unknown>) { return this.research.writerKeywords(await this.auth.requireFreshAccount(request), query); }

  @Post('admin/keywords/import')
  async importKeywords(@Req() request: Request, @Body() body: unknown) { return this.research.importKeywords(await this.auth.assertMutation(request), body); }

  @Delete('admin/keywords/batches/:id')
  async deleteBatch(@Req() request: Request, @Param('id') id: string) { return this.research.deleteBatch(await this.auth.assertMutation(request), id); }

  @Get('admin/rankings')
  async rankings(@Req() request: Request) { return this.research.rankings(await this.auth.requireFreshAccount(request)); }

  @Post('admin/rankings')
  async createRanking(@Req() request: Request, @Body() body: unknown) { return this.research.createRanking(await this.auth.assertMutation(request), body); }

  @Get('admin/rankings/:id')
  async ranking(@Req() request: Request, @Param('id') id: string) { return this.research.ranking(await this.auth.requireFreshAccount(request), id); }

  @Put('admin/rankings/:id')
  async updateRanking(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.research.updateRanking(await this.auth.assertMutation(request), id, body); }

  @Post('admin/rankings/:id/publish')
  async publishRanking(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.research.publishRanking(await this.auth.assertMutation(request), id, body); }

  @Post('admin/rankings/:id/withdraw')
  async withdrawRanking(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.research.withdrawRanking(await this.auth.assertMutation(request), id, body); }

  @Get('rankings')
  async publicRankings(@Query() query: Record<string, unknown>) { return this.research.publicRankings(query); }

  @Get('rankings/countries')
  async publicRankingCountries(@Req() request: Request) { return this.research.publicRankingCountries(searchContext(request).edgeCountry); }

  @Get('rankings/:id')
  async publicRanking(@Param('id') id: string) { return this.research.publicRanking(id); }
}
