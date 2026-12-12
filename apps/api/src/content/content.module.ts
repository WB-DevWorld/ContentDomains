import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ContentController } from './content.controller.js';
import { ContentService } from './content.service.js';
import { ContentEngagementService } from './content.engagement.js';
import { ContentReviewService } from './content.reviews.js';

@Module({ imports: [AuthModule], controllers: [ContentController], providers: [ContentService, ContentEngagementService, ContentReviewService], exports: [ContentService, ContentEngagementService] })
export class ContentModule {}
