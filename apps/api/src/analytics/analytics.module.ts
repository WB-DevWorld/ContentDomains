import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseService } from '../database.js';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsEvents } from './analytics-events.js';
import { InsightsService } from './insights.js';
import { SearchToVisitService } from './search-to-visit.js';

// Analytics events and insights (M-125). Exported so Explore search can record searches.
@Module({
  imports: [AuthModule],
  controllers: [AnalyticsController],
  providers: [
    { provide: AnalyticsEvents, inject: [DatabaseService], useFactory: (db: DatabaseService) => new AnalyticsEvents(db) },
    { provide: InsightsService, inject: [DatabaseService], useFactory: (db: DatabaseService) => new InsightsService(db) },
    { provide: SearchToVisitService, inject: [DatabaseService], useFactory: (db: DatabaseService) => new SearchToVisitService(db) },
  ],
  exports: [AnalyticsEvents],
})
export class AnalyticsModule {}
