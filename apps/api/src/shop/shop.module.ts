import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseService } from '../database.js';
import { BillingModule } from '../billing/billing.module.js';
import { BillingService } from '../billing/billing.service.js';
import { ShopController } from './shop.controller.js';
import { ShopService } from './shop.service.js';
import { ShopSaves } from './saves.js';
import { ShopSavesController } from './saves.controller.js';
import { ShopPlaces } from './places.js';
import { ShopPlacesController } from './places.controller.js';
import { ProductReviews } from './product-reviews.js';
import { ProductReviewsController } from './product-reviews.controller.js';
import { ProductRequests } from './product-requests.js';
import { ProductRequestsController } from './product-requests.controller.js';
import { CommerceModule } from '../commerce/commerce.module.js';
import { CommerceEvents } from '../commerce/commerce-events.js';
import { FlairocCatalog } from '../commerce/flairoc.js';

@Module({
  imports: [AuthModule, BillingModule, CommerceModule],
  controllers: [ShopController, ShopSavesController, ShopPlacesController, ProductReviewsController, ProductRequestsController],
  providers: [{ provide: ShopService, inject: [DatabaseService, BillingService, FlairocCatalog, CommerceEvents], useFactory: (db: DatabaseService, billing: BillingService, flairoc: FlairocCatalog, events: CommerceEvents) => new ShopService(db, billing, { flairoc, events }) },
    // M-145: saved products and their opt-in notices read the same catalogue.
    { provide: ShopSaves, inject: [DatabaseService, ShopService], useFactory: (db: DatabaseService, shop: ShopService) => new ShopSaves(db, shop) },
    // M-243: the delivery addresses a member keeps.
    { provide: ShopPlaces, inject: [DatabaseService], useFactory: (db: DatabaseService) => new ShopPlaces(db) },
    // M-146: reviews by people who received a product, and comparing products.
    { provide: ProductReviews, inject: [DatabaseService, ShopService], useFactory: (db: DatabaseService, shop: ShopService) => new ProductReviews(db, shop) },
    // M-182: what members ask the shop for.
    { provide: ProductRequests, inject: [DatabaseService, ShopService], useFactory: (db: DatabaseService, shop: ShopService) => new ProductRequests(db, shop) }],
})
export class ShopModule {}
