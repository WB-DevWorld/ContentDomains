import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseService } from '../database.js';
import { BillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';

@Module({
  imports: [AuthModule],
  controllers: [BillingController],
  providers: [{ provide: BillingService, inject: [DatabaseService], useFactory: (db: DatabaseService) => new BillingService(db) }],
  exports: [BillingService],
})
export class BillingModule {}
