import {
  ArgumentsHost, Body, Catch, Controller, Delete, ExceptionFilter, ForbiddenException, Get, HttpException,
  Param, Patch, Post, Put, Query, Req, UseFilters,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { ContentService } from './content.service.js';
import { ContentEngagementService } from './content.engagement.js';
import { ContentValidationError, DraftConflictError, uuidInput } from './content.policy.js';
import { ContentReviewService } from './content.reviews.js';
import { clientAddress, trustCloudflareClientIp } from './client-address.js';
import type { SearchContext } from './content.service.js';
import { AnalyticsEvents } from '../analytics/analytics-events.js';

/** Request facts for paid promotion (M-058): the edge country only behind a trusted Cloudflare edge. */
export function searchContext(request: Request): SearchContext {
  const trusted = trustCloudflareClientIp();
  const agent = request.headers['user-agent'];
  const country = request.headers['cf-ipcountry'];
  const edge = trusted && typeof country === 'string' && /^[A-Z]{2}$/.test(country) && !['XX', 'T1'].includes(country) ? country : null;
  return { userAgent: typeof agent === 'string' && agent.trim() ? agent.slice(0, 400) : null, address: clientAddress(request, trusted), edgeCountry: edge };
}

@Catch(ContentValidationError, DraftConflictError)
export class ContentValidationFilter implements ExceptionFilter {
  catch(error: ContentValidationError | DraftConflictError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof DraftConflictError) {
      response.status(409).json({ error: error.code, message: error.message, draft: error.draft });
      return;
    }
    response.status(400).json({ error: error.code, message: error.message });
  }
}

@Controller()
@UseFilters(new ContentValidationFilter())
export class ContentController {
  constructor(private readonly content: ContentService, private readonly auth: AuthService, private readonly engagement: ContentEngagementService, private readonly reviews: ContentReviewService, private readonly analytics?: AnalyticsEvents) {}

  @Get('collections')
  async collections(@Req() request: Request) {
    return this.content.listCollections(await this.auth.requireAccount(request));
  }

  @Get('collections/public')
  async publicCollections(@Req() request: Request, @Query() query: Record<string, unknown>) {
    return this.content.listPublicCollections(await this.optionalAccount(request), query);
  }

  @Get('collections/:id')
  async collection(@Req() request: Request, @Param('id') id: string, @Query() query: Record<string, unknown>) {
    return this.content.publicCollection(id, query, await this.optionalAccount(request));
  }

  @Get('accounts/:id/profile')
  async profile(@Req() request: Request, @Param('id') id: string, @Query() query: Record<string, unknown>) {
    return this.content.publicProfile(id, await this.optionalAccount(request), query);
  }

  @Patch('accounts/:id/profile')
  async updateProfile(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    const account = await this.auth.assertMutation(request);
    if (account.accountId !== uuidInput(id, 'Account')) throw new ForbiddenException('You can edit only the account you are using.');
    return this.content.updateProfile(account, body);
  }

  @Post('accounts/:id/follow')
  async follow(@Req() request: Request, @Param('id') id: string) {
    return this.engagement.setFollow(await this.auth.assertMutation(request), id, true);
  }

  @Delete('accounts/:id/follow')
  async unfollow(@Req() request: Request, @Param('id') id: string) {
    return this.engagement.setFollow(await this.auth.assertMutation(request), id, false);
  }

  @Patch('collections/:id/visibility')
  async setCollectionVisibility(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.content.setCollectionVisibility(await this.auth.assertMutation(request), id, body);
  }

  @Post('collections')
  async createCollection(@Req() request: Request, @Body() body: unknown) {
    return this.content.createCollection(await this.auth.assertMutation(request), body);
  }

  @Get('places')
  places(@Query() query: Record<string, unknown>) { return this.content.searchPlaces(query); }

  // POST so the device's coordinates never appear in an address or access log (M-092).
  @Post('places/nearby')
  async nearbyPlaces(@Req() request: Request, @Body() body: unknown) {
    await this.auth.assertMutation(request);
    return this.content.nearbyPlaces(body);
  }

  @Post('place-requests')
  async requestPlace(@Req() request: Request, @Body() body: unknown) {
    return this.content.requestPlace(await this.auth.assertMutation(request), body);
  }

  @Get('posts')
  async posts(@Req() request: Request, @Query() query: Record<string, unknown>) {
    return this.content.listPosts(query, undefined, await this.optionalAccount(request));
  }

  @Get('feed/sponsored')
  async feedSponsored(@Req() request: Request, @Query() query: Record<string, unknown>) {
    return this.content.feedSponsored(await this.optionalAccount(request), searchContext(request), query);
  }

  @Get('search')
  async search(@Req() request: Request, @Query() query: Record<string, unknown>) {
    const viewer = await this.optionalAccount(request);
    const context = searchContext(request);
    const result = await this.content.searchPublic(query, viewer, context);
    // M-125: the first page of a search with words or a place is recorded, after the answer
    // is ready and without waiting for the write. Measurement never breaks a search.
    if (this.analytics && !query.cursor) {
      const text = (value: unknown) => typeof value === 'string' ? value : '';
      const words = text(query.q), area = text(query.area);
      if (words.trim() || area.trim()) {
        void this.analytics.recordSearch(
          { words, area, domain: text(query.domain) || 'hair', results: result.posts.length + result.sponsored.length + result.services.length, filtered: Boolean((query.style && query.style !== 'All styles') || result.filters?.maxPrice || result.filters?.homeVisits) },
          this.analytics.visitor(viewer ?? null, context.address ?? '', context.userAgent ?? ''),
        );
      }
    }
    // The page reads items. The same list under a second name doubled every answer (M-198).
    const { posts: _posts, ...answer } = result;
    return answer;
  }

  @Get('people/share-search')
  async shareSearch(@Req() request: Request, @Query() query: Record<string, unknown>) {
    return this.content.findPeopleToShare(await this.auth.requireAccount(request), query);
  }

  @Get('collections/:id/privacy-impact')
  async collectionPrivacyImpact(@Req() request: Request, @Param('id') id: string) {
    return this.content.collectionPrivacyImpact(await this.auth.requireAccount(request), id);
  }

  @Get('posts/:id/privacy-impact')
  async postPrivacyImpact(@Req() request: Request, @Param('id') id: string) {
    return this.content.postPrivacyImpact(await this.auth.requireAccount(request), id);
  }

  @Get('people')
  async people(@Req() request: Request, @Query() query: Record<string, unknown>) {
    return this.content.listPeople(query, await this.optionalAccount(request), { covers: true, sponsored: true, context: searchContext(request) });
  }

  @Get('saved')
  async saved(@Req() request: Request, @Query() query: Record<string, unknown>) {
    return this.content.listSaved(await this.auth.requireAccount(request), query);
  }

  @Get('my/posts')
  async ownPosts(@Req() request: Request, @Query() query: Record<string, unknown>) {
    const account = await this.auth.requireAccount(request);
    return this.content.listPosts(query, account.accountId, account.accountId);
  }

  @Post('posts')
  async createPost(@Req() request: Request, @Body() body: unknown) {
    return this.content.createPost(await this.auth.assertMutation(request), body);
  }

  @Get('studio/draft')
  async readDraft(@Req() request: Request) {
    return this.content.readDraft(await this.auth.requireAccount(request));
  }

  @Put('studio/draft')
  async saveDraft(@Req() request: Request, @Body() body: unknown) {
    return this.content.saveDraft(await this.auth.assertMutation(request), body);
  }

  @Delete('studio/draft')
  async discardDraft(@Req() request: Request, @Body() body: unknown) {
    return this.content.discardDraft(await this.auth.assertMutation(request), body);
  }

  @Delete('collections/:id')
  async deleteCollection(@Req() request: Request, @Param('id') id: string) {
    return this.auth.withDeletionCheck(request, actor => this.content.deleteCollection(actor, id));
  }

  @Delete('posts/:id')
  async deletePost(@Req() request: Request, @Param('id') id: string) {
    return this.auth.withDeletionCheck(request, actor => this.content.deletePost(actor, id));
  }

  @Patch('posts/:id/article')
  async editArticle(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.content.editArticle(await this.auth.assertMutation(request), id, body);
  }

  @Patch('posts/:id')
  async editManagedPost(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.content.editManagedPost(await this.auth.assertMutation(request), id, body);
  }

  @Post('posts/:id/article/approve')
  async approveArticle(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.content.approveArticle(await this.auth.assertMutation(request), id, body);
  }

  @Get('posts/:id')
  async post(@Req() request: Request, @Param('id') id: string, @Query('key') key?: string) {
    return this.content.getPost(id, await this.optionalAccount(request), key);
  }

  @Get('posts/:id/page')
  async postPage(@Req() request: Request, @Param('id') id: string, @Query('key') key?: string) {
    return this.engagement.postPage(id, await this.optionalAccount(request), key);
  }

  @Get('posts/:id/related')
  async related(@Req() request: Request, @Param('id') id: string, @Query('key') key?: string) {
    return this.content.relatedPosts(id, await this.optionalAccount(request), key);
  }

  @Patch('posts/:id/style')
  async setPostStyle(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.content.setPostStyle(await this.auth.assertMutation(request), id, body);
  }

  @Patch('posts/:id/visibility')
  async setPostVisibility(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.content.setPostVisibility(await this.auth.assertMutation(request), id, body);
  }

  @Get('offerings')
  async offerings(@Req() request: Request, @Query('accountId') accountId?: string) {
    if (accountId) return this.content.listOfferings(uuidInput(accountId, 'Account'), await this.optionalAccount(request));
    const account = await this.auth.requireAccount(request);
    return this.content.listOfferings(account.accountId, account.accountId);
  }

  @Post('offerings')
  async createOffering(@Req() request: Request, @Body() body: unknown) {
    return this.content.createOffering(await this.auth.assertMutation(request), body);
  }

  /** Somebody else's service to recommend in a post (M-220). */
  @Get('offerings/find')
  async findService(@Req() request: Request, @Query('q') q?: string) {
    return this.content.servicesToRecommend(await this.auth.requireAccount(request), q);
  }
  @Get('offerings/:id')
  async offering(@Req() request: Request, @Param('id') id: string) {
    return this.content.getOffering(id, await this.optionalAccount(request));
  }

  @Patch('offerings/:id')
  async updateOffering(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.content.updateOffering(await this.auth.assertMutation(request), id, body);
  }

  @Get('offerings/:id/reviews')
  async offeringReviews(@Req() request: Request, @Param('id') id: string) {
    return this.reviews.offeringReviews(id, await this.optionalAccount(request));
  }

  @Post('offerings/:id/reviews')
  async writeReview(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.reviews.writeReview(await this.auth.assertMutation(request), id, body);
  }

  @Post('reviews/:id/reply')
  async replyToReview(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.reviews.reply(await this.auth.assertMutation(request), id, body);
  }

  @Get('accounts/:id/reviews')
  async sellerReviews(@Req() request: Request, @Param('id') id: string) {
    return this.reviews.sellerReviews(id, await this.optionalAccount(request));
  }

  @Post('offerings/:id/archive')
  async archiveOffering(@Req() request: Request, @Param('id') id: string) {
    return this.reviews.setArchived(await this.auth.assertMutation(request), id, true);
  }

  @Post('offerings/:id/unarchive')
  async unarchiveOffering(@Req() request: Request, @Param('id') id: string) {
    return this.reviews.setArchived(await this.auth.assertMutation(request), id, false);
  }

  @Get('enquiries')
  async enquiries(@Req() request: Request, @Query('box') box: unknown) { return this.content.listEnquiries(await this.auth.requireAccount(request), box); }

  @Post('enquiries')
  async createEnquiry(@Req() request: Request, @Body() body: unknown) {
    return this.content.createEnquiry(await this.auth.assertMutation(request), body);
  }

  @Get('enquiries/:id')
  async enquiry(@Req() request: Request, @Param('id') id: string) {
    return this.content.getEnquiry(await this.auth.requireAccount(request), id);
  }

  @Post('enquiries/:id/replies')
  async reply(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.content.replyToEnquiry(await this.auth.assertMutation(request), id, body);
  }

  @Post('enquiries/:id/read')
  async readEnquiry(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.content.readEnquiryMessages(await this.auth.assertMutation(request), id, body);
  }

  @Post('enquiries/:id/close')
  async closeEnquiry(@Req() request: Request, @Param('id') id: string) {
    return this.content.closeEnquiry(await this.auth.assertMutation(request), id);
  }

  @Post('enquiries/:id/messages/:messageId/report')
  async reportMessage(@Req() request: Request, @Param('id') id: string, @Param('messageId') messageId: string, @Body() body: unknown) {
    return this.content.reportEnquiryMessage(await this.auth.assertMutation(request), id, messageId, body);
  }

  @Get('posts/:id/comments')
  async comments(@Req() request: Request, @Param('id') id: string, @Query() query: Record<string, unknown>) {
    return this.engagement.comments(id, query, await this.optionalAccount(request));
  }

  @Post('posts/:id/comments')
  async comment(@Req() request: Request, @Param('id') id: string, @Body() body: unknown, @Query('key') key?: string) {
    return this.engagement.createComment(await this.auth.assertMutation(request), id, body, key);
  }

  @Post('posts/:id/like')
  async like(@Req() request: Request, @Param('id') id: string, @Query('key') key?: string) {
    return this.engagement.setLike(await this.auth.assertMutation(request), id, true, key);
  }

  @Delete('posts/:id/like')
  async unlike(@Req() request: Request, @Param('id') id: string, @Query('key') key?: string) {
    return this.engagement.setLike(await this.auth.assertMutation(request), id, false, key);
  }

  @Post('posts/:id/save')
  async savePost(@Req() request: Request, @Param('id') id: string) {
    return this.engagement.setSave(await this.auth.assertMutation(request), id, true);
  }

  @Delete('posts/:id/save')
  async unsavePost(@Req() request: Request, @Param('id') id: string) {
    return this.engagement.setSave(await this.auth.assertMutation(request), id, false);
  }

  @Post('posts/:id/reports')
  async report(@Req() request: Request, @Param('id') id: string, @Body() body: unknown, @Query('key') key?: string) {
    return this.engagement.report(await this.auth.assertMutation(request), id, body, key);
  }

  @Post('comments/:id/reports')
  async reportComment(@Req() request: Request, @Param('id') id: string, @Body() body: unknown, @Query('key') key?: string) {
    return this.engagement.reportMember(await this.auth.assertMutation(request), 'comment', id, body, key);
  }

  @Post('accounts/:id/reports')
  async reportProfile(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.engagement.reportMember(await this.auth.assertMutation(request), 'profile', id, body);
  }

  @Delete('comments/:id')
  async deleteComment(@Req() request: Request, @Param('id') id: string) {
    return this.auth.withDeletionCheck(request, actor => this.engagement.deleteComment(actor, id));
  }

  @Get('me/interests')
  async interests(@Req() request: Request) { return this.content.interests((await this.auth.requireAccount(request)).accountId); }

  @Put('me/interests')
  async setInterests(@Req() request: Request, @Body() body: unknown) { return this.content.setInterests(await this.auth.assertMutation(request), body); }

  /** M-178: the member's own WhatsApp number, which nobody else can read here. */
  @Get('me/whatsapp')
  async whatsapp(@Req() request: Request) { return this.content.whatsapp(await this.auth.requireAccount(request)); }

  @Put('me/whatsapp')
  async setWhatsapp(@Req() request: Request, @Body() body: unknown) { return this.content.setWhatsapp((await this.auth.assertMutation(request)).accountId, body); }

  /** M-216: the people this account invited on WhatsApp. Numbers travel in the body, never in an address. */
  @Get('me/contacts')
  async contacts(@Req() request: Request, @Query() query: Record<string, unknown>) { return this.content.contacts(await this.auth.requireAccount(request), query); }

  @Post('me/contacts')
  async saveContact(@Req() request: Request, @Body() body: unknown) { return this.content.saveContact(await this.auth.assertMutation(request), body); }

  @Delete('me/contacts/:id')
  async removeContact(@Req() request: Request, @Param('id') id: string) { return this.auth.withDeletionCheck(request, actor => this.content.removeContact(actor, id)); }

  @Get('me/asks')
  async askSettings(@Req() request: Request) { return this.content.askSettings((await this.auth.requireAccount(request)).accountId); }

  @Put('me/asks')
  async setAskSettings(@Req() request: Request, @Body() body: unknown) { return this.content.setAskSettings(await this.auth.assertMutation(request), body); }

  @Get('me/recommendations')
  async recommendationSettings(@Req() request: Request) { return this.content.recommendationSettings((await this.auth.requireAccount(request)).accountId); }

  @Put('me/recommendations')
  async setRecommendationSettings(@Req() request: Request, @Body() body: unknown) { return this.content.setRecommendationSettings(await this.auth.assertMutation(request), body); }

  @Get('me/blocks')
  async blocks(@Req() request: Request) {
    return this.engagement.blocks(await this.auth.requireAccount(request));
  }

  @Post('me/reports/:kind/:id/appeal')
  async appealReport(@Req() request: Request, @Param('kind') kind: string, @Param('id') id: string, @Body() body: unknown) {
    return this.engagement.appealReport(await this.auth.assertMutation(request), kind, id, body);
  }

  @Get('me/reports')
  async myReports(@Req() request: Request) {
    return this.engagement.myReports(await this.auth.requireAccount(request));
  }

  @Post('accounts/:id/block')
  async block(@Req() request: Request, @Param('id') id: string) {
    return this.engagement.block(await this.auth.assertMutation(request), id);
  }

  @Delete('accounts/:id/block')
  async unblock(@Req() request: Request, @Param('id') id: string) {
    return this.engagement.block(await this.auth.assertMutation(request), id, true);
  }

  @Get('posts/:id/attachments')
  async attachments(@Req() request: Request, @Param('id') id: string, @Query('key') key?: string) { return this.engagement.attachments(id, await this.optionalAccount(request), key); }

  @Post('posts/:id/attachment')
  async attach(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.engagement.attachOffering(await this.auth.assertMutation(request), id, body);
  }

  @Delete('posts/:id/attachment')
  async removeAttachment(@Req() request: Request, @Param('id') id: string) {
    return this.engagement.removeAttachment(await this.auth.assertMutation(request), id);
  }

  @Patch('posts/:id/attachment-policy')
  async attachmentPolicy(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.engagement.setAttachmentPolicy(await this.auth.assertMutation(request), id, body);
  }

  private async optionalAccount(request: Request): Promise<string | undefined> {
    try { return (await this.auth.requireAccount(request)).accountId; }
    catch (error) {
      if (error instanceof HttpException && [401, 403].includes(error.getStatus())) return undefined;
      throw error;
    }
  }
}
