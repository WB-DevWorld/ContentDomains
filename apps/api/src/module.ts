import { Module } from '@nestjs/common';
import { DatabaseModule } from './database.js';
import { HealthModule } from './health.js';
import { AuthModule } from './auth/auth.module.js';
import { ContentModule } from './content/content.module.js';
import { MediaModule } from './media.js';
import { AdminModule } from './admin/admin.module.js';
import { BillingModule } from './billing/billing.module.js';
@Module({imports:[DatabaseModule,HealthModule,AuthModule,ContentModule,MediaModule,AdminModule,BillingModule]})
export class AppModule {}

