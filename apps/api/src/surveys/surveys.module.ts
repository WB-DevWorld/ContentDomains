import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { DatabaseService } from '../database.js';
import { SurveyController } from './surveys.controller.js';
import { SurveyService } from './surveys.js';

// Quick questions (M-134): the question bank, answers, results and member settings.
@Module({
  imports: [AuthModule, AnalyticsModule],
  controllers: [SurveyController],
  providers: [{ provide: SurveyService, inject: [DatabaseService], useFactory: (db: DatabaseService) => new SurveyService(db) }],
})
export class SurveyModule {}
