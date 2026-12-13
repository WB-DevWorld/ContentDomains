import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseService } from '../database.js';
import { CommerceController } from './commerce.controller.js';
import { CommerceEvents } from './commerce-events.js';
import { FlairocCatalog } from './flairoc.js';
import { RevenueService } from './revenue.js';

// FLAIROC channel (M-073), commerce events and the revenue report (M-074). The shop
// module imports this one so the shop, the redirect and the report share one FLAIROC
// source (and its feed cache) and one event recorder.
@Module({
  imports: [AuthModule],
  controllers: [CommerceController],
  providers: [
    { provide: FlairocCatalog, useFactory: () => new FlairocCatalog({ env: process.env }) },
    { provide: CommerceEvents, inject: [DatabaseService], useFactory: (db: DatabaseService) => new CommerceEvents(db) },
    { provide: RevenueService, inject: [DatabaseService, FlairocCatalog], useFactory: (db: DatabaseService, flairoc: FlairocCatalog) => new RevenueService(db, flairoc, process.env) },
  ],
  exports: [FlairocCatalog, CommerceEvents],
})
export class CommerceModule {}
