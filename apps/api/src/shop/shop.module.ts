import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseService } from '../database.js';
import { BillingModule } from '../billing/billing.module.js';
import { BillingService } from '../billing/billing.service.js';
import { ShopController } from './shop.controller.js';
import { ShopService } from './shop.service.js';
import { ShopSaves } from './saves.js';
import { ShopSavesController } from './saves.controller.js';
import { CommerceModule } from '../commerce/commerce.module.js';
import { CommerceEvents } from '../commerce/commerce-events.js';
import { FlairocCatalog } from '../commerce/flairoc.js';

@Module({
  imports: [AuthModule, BillingModule, CommerceModule],
  controllers: [ShopController, ShopSavesController],
  providers: [{ provide: ShopService, inject: [DatabaseService, BillingService, FlairocCatalog, CommerceEvents], useFactory: (db: DatabaseService, billing: BillingService, flairoc: FlairocCatalog, events: CommerceEvents) => new ShopService(db, billing, { flairoc, events }) },
    // M-145: saved products and their opt-in notices read the same catalogue.
    { provide: ShopSaves, inject: [DatabaseService, ShopService], useFactory: (db: DatabaseService, shop: ShopService) => new ShopSaves(db, shop) }],
})
export class ShopModule {}
