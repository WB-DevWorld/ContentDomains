import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ContentController } from './content.controller.js';
import { ContentService } from './content.service.js';
import { ContentEngagementService } from './content.engagement.js';
import { ContentReviewService } from './content.reviews.js';
import { FeaturedController } from './featured.controller.js';
import { FeaturedService } from './featured.service.js';

@Module({ imports: [AuthModule], controllers: [ContentController, FeaturedController], providers: [ContentService, ContentEngagementService, ContentReviewService, FeaturedService], exports: [ContentService, ContentEngagementService] })
export class ContentModule {}
