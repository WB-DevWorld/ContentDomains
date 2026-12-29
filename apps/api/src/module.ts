import { Module } from '@nestjs/common';
import { DatabaseModule } from './database.js';
import { HealthModule } from './health.js';
import { AuthModule } from './auth/auth.module.js';
import { ContentModule } from './content/content.module.js';
import { MediaModule } from './media.js';
import { AdminModule } from './admin/admin.module.js';
import { BillingModule } from './billing/billing.module.js';
import { ShopModule } from './shop/shop.module.js';
import { ShopVisibilityModule } from './shop/shop-visibility.module.js';
import { CommerceModule } from './commerce/commerce.module.js';
import { PromotionModule } from './promotions/promotion.module.js';
import { WalletModule } from './wallet/wallet.module.js';
import { PushModule } from './push/push.module.js';
import { AccountLinksModule } from './account-links.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { CountriesModule } from './countries/countries.js';
import { BookingModule } from './bookings/booking.module.js';
import { IntelligenceModule } from './intelligence/intelligence.module.js';
import { SurveyModule } from './surveys/surveys.module.js';
import { AlertsModule } from './alerts/alerts.module.js';
import { ContactModule } from './contact/contact.module.js';
@Module({imports:[DatabaseModule,HealthModule,AuthModule,ContentModule,MediaModule,AdminModule,BillingModule,ShopVisibilityModule,ShopModule,CommerceModule,PromotionModule,WalletModule,PushModule,AccountLinksModule,AnalyticsModule,CountriesModule,BookingModule,IntelligenceModule,SurveyModule,ContactModule,AlertsModule]})
export class AppModule {}
