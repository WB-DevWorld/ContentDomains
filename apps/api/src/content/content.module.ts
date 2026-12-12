import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ContentController } from './content.controller.js';
import { ContentService } from './content.service.js';
import { ContentEngagementService } from './content.engagement.js';
import { AccountDataService } from './account-data.js';
import { AccountDataController } from './account-data.controller.js';
import { ContentReviewService } from './content.reviews.js';
import { FeaturedController } from './featured.controller.js';
import { FeaturedService } from './featured.service.js';
import { InstallController } from './install.controller.js';
import { InstallService } from './install.service.js';

@Module({ imports: [AuthModule], controllers: [ContentController, AccountDataController, FeaturedController, InstallController], providers: [AccountDataService, ContentService, ContentEngagementService, ContentReviewService, FeaturedService, InstallService], exports: [ContentService, ContentEngagementService] })
export class ContentModule {}
