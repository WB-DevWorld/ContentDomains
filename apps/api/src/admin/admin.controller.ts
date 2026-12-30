import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { networkCountry } from '../countries/country-settings.js';
import { AuthService } from '../auth/auth.service.js';
import { AdminService } from './admin.service.js';
import { SeedService } from './seed.service.js';
import { UsersService } from './users.service.js';
import { StaffRequestsService } from './staff-requests.js';
import { ContentReviewsService } from './content-reviews.js';
import { AiKeysService } from './ai-keys.service.js';
import { TestDataService } from './test-data/test-data.service.js';

@Controller()
export class AdminController {
  constructor(private readonly admin: AdminService, private readonly auth: AuthService, private readonly seed: SeedService, private readonly users: UsersService, private readonly requests: StaffRequestsService, private readonly keys: AiKeysService, private readonly testData: TestDataService, private readonly contentReviews: ContentReviewsService) {}

  // Staging test data (M-082): admins only, refused unless APP_ORIGIN is staging or local.
  @Get('admin/test-data')
  async testDataStatus(@Req() request: Request) { return this.testData.status(await this.auth.requireFreshAccount(request)); }

  @Post('admin/test-data')
  async loadTestData(@Req() request: Request) { return this.testData.load(await this.auth.assertMutation(request)); }

  @Delete('admin/test-data')
  async removeTestData(@Req() request: Request) { return this.testData.remove(await this.auth.assertMutation(request)); }

  @Get('admin/users')
  async listUsers(@Req() request: Request, @Query() query: Record<string, unknown>) { return this.users.list(await this.auth.requireFreshAccount(request), query); }

  @Put('admin/users/:id/plan')
  async setUserPlan(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.users.setPlan(await this.auth.assertRecentPassword(request), id, body); }

  // M-109: staff rename an account or clear its handle; approvals for plans and curated accounts.
  @Put('admin/users/:id/name')
  async renameAccount(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.requests.rename(await this.auth.assertMutation(request), id, body); }

  @Delete('admin/users/:id/handle')
  async clearAccountHandle(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.requests.clearHandle(await this.auth.assertMutation(request), id, body); }

  @Get('admin/requests')
  async staffRequests(@Req() request: Request) { return this.requests.list(await this.auth.requireFreshAccount(request)); }

  @Post('admin/requests/:id/approve')
  async approveStaffRequest(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.requests.approve(await this.auth.assertRecentPassword(request), id, body); }

  @Post('admin/requests/:id/reject')
  async rejectStaffRequest(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.requests.reject(await this.auth.assertMutation(request), id, body); }

  @Post('admin/requests/:id/cancel')
  async cancelStaffRequest(@Req() request: Request, @Param('id') id: string) { return this.requests.cancel(await this.auth.assertMutation(request), id); }

  @Put('admin/curated-settings')
  async setCuratedSettings(@Req() request: Request, @Body() body: unknown) { return this.requests.setCuratedSettings(await this.auth.assertRecentPassword(request), body); }

  @Put('admin/users/:id/deactivation')
  async setUserDeactivation(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.users.setDeactivation(await this.auth.assertRecentPassword(request), id, body); }

  @Get('admin/summary')
  async summary(@Req() request: Request) { return this.admin.attentionSummary(await this.auth.requireFreshAccount(request)); }

  @Get('admin/review')
  async queue(@Req() request: Request) { return this.admin.reviewQueue(await this.auth.requireFreshAccount(request)); }

  @Get('admin/posts/:id')
  async source(@Req() request: Request, @Param('id') id: string) { return this.admin.postSource(await this.auth.requireFreshAccount(request), id); }

  @Post('admin/posts/:id/review')
  async publish(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.admin.publishReviewedPost(await this.auth.assertMutation(request), id, body); }

  @Post('admin/posts/:id/remove')
  async remove(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.admin.removePost(await this.auth.assertMutation(request), id, body); }

  @Post('admin/service-attachments/:id/review')
  async reviewServiceAttachment(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.admin.reviewServiceAttachment(await this.auth.assertMutation(request), id, body); }

  @Get('admin/report-appeals')
  async reportAppeals(@Req() request: Request) { return this.admin.reportAppeals(await this.auth.requireFreshAccount(request)); }

  @Post('admin/report-appeals/:id/decide')
  async decideReportAppeal(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.admin.decideReportAppeal(await this.auth.assertMutation(request), id, body); }

  // M-146: a member asks for another look at a decision on their own content; staff answer.
  @Get('me/content-decisions')
  async contentDecisions(@Req() request: Request) { return this.contentReviews.decisions(await this.auth.requireAccount(request)); }

  @Post('me/content-decisions/:id/review')
  async askContentReview(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.contentReviews.ask(await this.auth.assertMutation(request), id, body); }

  @Get('admin/content-reviews')
  async contentReviewQueue(@Req() request: Request) { return this.contentReviews.queue(await this.auth.requireFreshAccount(request)); }

  @Post('admin/content-reviews/:id/decide')
  async decideContentReview(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.contentReviews.decide(await this.auth.assertMutation(request), id, body); }

  @Post('admin/reports/:id/resolve')
  async resolveReport(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.admin.resolveReport(await this.auth.assertMutation(request), id, body); }

  @Post('admin/place-requests/:id/approve')
  async approvePlace(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.admin.approvePlace(await this.auth.assertMutation(request), id, body); }

  @Post('admin/place-requests/:id/reject')
  async rejectPlace(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.admin.rejectPlace(await this.auth.assertMutation(request), id, body); }

  @Get('admin/moderation/reasons')
  async moderationReasons(@Req() request: Request) { await this.auth.requireFreshAccount(request); return this.admin.moderationReasons(); }

  @Get('admin/posts/:id/article')
  async staffArticle(@Req() request: Request, @Param('id') id: string) { return this.admin.staffArticle(await this.auth.requireFreshAccount(request), id); }

  @Put('admin/posts/:id/article')
  async staffEditArticle(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.admin.staffEditArticle(await this.auth.assertMutation(request), id, body); }

  @Post('admin/posts/:id/article/regenerate')
  async staffRegenerateArticle(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.admin.staffRegenerateArticle(await this.auth.assertMutation(request), id, body); }

  @Get('admin/articles')
  async articleList(@Req() request: Request, @Query() query: Record<string, unknown>) { return this.admin.articleList(await this.auth.requireFreshAccount(request), query); }

  @Post('admin/articles/generate')
  async generateArticles(@Req() request: Request, @Body() body: unknown) { return this.admin.generateArticles(await this.auth.assertMutation(request), body); }

  @Get('admin/managed-accounts')
  async managedAccounts(@Req() request: Request) { return this.admin.managedAccounts(await this.auth.requireFreshAccount(request)); }

  @Post('admin/managed-accounts')
  async createManagedAccount(@Req() request: Request, @Body() body: unknown) { return this.admin.createManagedAccount(await this.auth.assertMutation(request), body); }

  @Post('admin/managed-accounts/import')
  async importManagedAccounts(@Req() request: Request, @Body() body: unknown) { return this.seed.importAccounts(await this.auth.assertMutation(request), body); }

  @Post('admin/managed-accounts/:id/posts/import')
  async importManagedPosts(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.seed.importPosts(await this.auth.assertMutation(request), id, body); }

  @Post('admin/managed-accounts/:id/media/generate')
  async generateManagedImage(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.seed.generateImage(await this.auth.assertMutation(request), id, body); }

  @Get('admin/managed-accounts/:id/media/generated')
  async generatedManagedImages(@Req() request: Request, @Param('id') id: string) { return this.seed.generatedImages(await this.auth.requireFreshAccount(request), id); }

  @Put('admin/managed-accounts/:id/media/:assetId/source')
  async recordManagedMediaSource(@Req() request: Request, @Param('id') id: string, @Param('assetId') assetId: string, @Body() body: unknown) { return this.seed.recordSource(await this.auth.assertMutation(request), id, assetId, body); }

  @Put('admin/managed-accounts/:id/plan')
  async setManagedAccountPlan(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.admin.setManagedAccountPlan(await this.auth.assertRecentPassword(request), id, body); }

  @Get('admin/moderation')
  async moderationQueue(@Req() request: Request) { return this.admin.moderationQueue(await this.auth.requireFreshAccount(request)); }

  @Post('admin/moderation/:kind/:id')
  async moderate(@Req() request: Request, @Param('kind') kind: string, @Param('id') id: string, @Body() body: unknown) { return this.admin.moderate(await this.auth.assertMutation(request), kind, id, body); }

  @Post('admin/moderation/message/:id/dismiss')
  async dismissMessageReports(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) { return this.admin.dismissMessageReports(await this.auth.assertMutation(request), id, body); }

  @Post('admin/moderation/:kind/:id/dismiss')
  async dismissMemberReports(@Req() request: Request, @Param('kind') kind: string, @Param('id') id: string, @Body() body: unknown) { return this.admin.dismissMemberReports(await this.auth.assertMutation(request), kind, id, body); }

  @Get('admin/moderation/:kind/:id')
  async moderationHistory(@Req() request: Request, @Param('kind') kind: string, @Param('id') id: string) { return this.admin.moderationHistory(await this.auth.requireFreshAccount(request), kind, id); }

  @Get('admin/settings/articles')
  async articleSettings(@Req() request: Request) { return this.admin.articleSettings(await this.auth.requireFreshAccount(request)); }

  @Put('admin/settings/articles')
  async updateArticleSettings(@Req() request: Request, @Body() body: unknown) { return this.admin.updateArticleSettings(await this.auth.assertMutation(request), body); }

  // M-046: write-only AI keys and the automatic-articles switch. Changes need a recent password.
  @Get('admin/settings/keys')
  async aiKeys(@Req() request: Request) { return this.keys.view(await this.auth.requireFreshAccount(request)); }

  @Put('admin/settings/keys/auto-articles')
  async setAutoArticles(@Req() request: Request, @Body() body: unknown) { return this.keys.setAutoArticles(await this.auth.assertRecentPassword(request), body); }

  @Put('admin/settings/keys/:provider')
  async setAiKey(@Req() request: Request, @Param('provider') provider: string, @Body() body: unknown) { return this.keys.setKey(await this.auth.assertRecentPassword(request), provider, body); }

  @Delete('admin/settings/keys/:provider')
  async removeAiKey(@Req() request: Request, @Param('provider') provider: string) { return this.keys.removeKey(await this.auth.assertRecentPassword(request), provider); }

  @Get('admin/settings/ai')
  async aiSettings(@Req() request: Request) { return this.admin.aiSettings(await this.auth.requireFreshAccount(request)); }

  @Put('admin/settings/ai')
  async updateAiSettings(@Req() request: Request, @Body() body: unknown) { return this.admin.updateAiSettings(await this.auth.assertMutation(request), body); }

  @Post('admin/settings/ai/prices/check')
  async checkAiPrices(@Req() request: Request) { return this.admin.checkAiPrices(await this.auth.assertMutation(request)); }

  @Post('admin/settings/ai/prices/apply')
  async applyAiPrices(@Req() request: Request, @Body() body: unknown) { return this.admin.applyAiPrices(await this.auth.assertMutation(request), body); }

  @Get('notifications')
  async notifications(@Req() request: Request) { return this.admin.notifications(await this.auth.requireAccount(request), networkCountry(request)); }

  @Patch('notifications/:id/read')
  async readNotification(@Req() request: Request, @Param('id') id: string) { return this.admin.markNotificationRead(await this.auth.assertMutation(request), id); }
}
