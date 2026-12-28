import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseService } from '../database.js';
import { BillingModule } from '../billing/billing.module.js';
import { BillingService } from '../billing/billing.service.js';
import { BookingController } from './booking.controller.js';
import { BookingService } from './booking.service.js';
import { ContentReviewService } from '../content/content.reviews.js';
import { VisitReviewController } from './visit-review.controller.js';
import { VisitReviews } from './visit-reviews.js';

@Module({
  imports: [AuthModule, BillingModule],
  controllers: [BookingController, VisitReviewController],
  providers: [{ provide: VisitReviews, inject: [DatabaseService], useFactory: (db: DatabaseService) => new VisitReviews(db, new ContentReviewService(db)) }, { provide: BookingService, inject: [DatabaseService, BillingService], useFactory: (db: DatabaseService, billing: BillingService) => new BookingService(db, billing) }],
})
export class BookingModule {}
