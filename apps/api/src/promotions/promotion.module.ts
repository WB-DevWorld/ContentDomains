import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseService } from '../database.js';
import { BillingModule } from '../billing/billing.module.js';
import { BillingService } from '../billing/billing.service.js';
import { ContentModule } from '../content/content.module.js';
import { ContentService } from '../content/content.service.js';
import { PromotionController } from './promotion.controller.js';
import { PromotionService } from './promotion.service.js';
import { AdsController } from './ads.controller.js';
import { AdsService } from './ads.service.js';

@Module({
  imports: [AuthModule, BillingModule, ContentModule],
  controllers: [PromotionController, AdsController],
  providers: [{ provide: PromotionService, inject: [DatabaseService, BillingService, ContentService], useFactory: (db: DatabaseService, billing: BillingService, content: ContentService) => new PromotionService(db, billing, content) },
    { provide: AdsService, inject: [DatabaseService], useFactory: (db: DatabaseService) => new AdsService(db) }],
})
export class PromotionModule {}
