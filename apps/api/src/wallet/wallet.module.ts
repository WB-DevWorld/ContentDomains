import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseService } from '../database.js';
import { BillingModule } from '../billing/billing.module.js';
import { BillingService } from '../billing/billing.service.js';
import { WalletController } from './wallet.controller.js';
import { WalletService } from './wallet.service.js';

@Module({
  imports: [AuthModule, BillingModule],
  controllers: [WalletController],
  providers: [{ provide: WalletService, inject: [DatabaseService, BillingService], useFactory: (db: DatabaseService, billing: BillingService) => new WalletService(db, billing) }],
})
export class WalletModule {}
