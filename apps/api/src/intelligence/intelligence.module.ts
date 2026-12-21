import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { BillingService } from '../billing/billing.service.js';
import { DatabaseService } from '../database.js';
import { IntelligenceController } from './intelligence.controller.js';
import { IntelligenceService } from './intelligence.service.js';
import { PilotController } from './pilot.controller.js';
import { PilotService } from './pilot.service.js';

// Data & Intelligence plans and the business pilot offer (M-135).
@Module({
  imports: [AuthModule, BillingModule],
  controllers: [IntelligenceController, PilotController],
  providers: [
    {
      provide: IntelligenceService, inject: [DatabaseService, BillingService],
      useFactory: (db: DatabaseService, billing: BillingService) => {
        const service = new IntelligenceService(db);
        // Signed Paystack webhooks arrive at billing's address; ours are passed on by reference.
        billing.onPaystackReference((reference) => service.paystackReference(reference));
        return service;
      },
    },
    { provide: PilotService, inject: [DatabaseService], useFactory: (db: DatabaseService) => new PilotService(db) },
  ],
  exports: [IntelligenceService],
})
export class IntelligenceModule {}
