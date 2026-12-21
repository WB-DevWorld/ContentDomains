import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseService } from '../database.js';
import { BillingModule } from '../billing/billing.module.js';
import { BillingService } from '../billing/billing.service.js';
import { BookingController } from './booking.controller.js';
import { BookingService } from './booking.service.js';

@Module({
  imports: [AuthModule, BillingModule],
  controllers: [BookingController],
  providers: [{ provide: BookingService, inject: [DatabaseService, BillingService], useFactory: (db: DatabaseService, billing: BillingService) => new BookingService(db, billing) }],
})
export class BookingModule {}
