import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AnalyticsModule } from '../analytics/analytics.module.js';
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
import { ContentDomainsController, ContentDomainsService } from './content-domains.js';
import { DeletionSettingsService } from './erase-text.js';
import { WriteLimitsController } from './write-limits.controller.js';
import { WriteLimitsService } from './write-limits.js';
import { ShareController } from './share.controller.js';
import { TranscriptController } from './transcripts.controller.js';
import { TranscriptService } from './transcripts.js';
import { ShareService } from './share.service.js';

@Module({ imports: [AuthModule, AnalyticsModule], controllers: [ContentController, AccountDataController, FeaturedController, InstallController, ShareController, WriteLimitsController, ContentDomainsController, TranscriptController], providers: [ContentDomainsService, AccountDataService, ContentService, ContentEngagementService, ContentReviewService, FeaturedService, InstallService, ShareService, WriteLimitsService, DeletionSettingsService, TranscriptService], exports: [ContentService, ContentEngagementService] })
export class ContentModule {}
