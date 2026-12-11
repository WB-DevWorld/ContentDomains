import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';
import { SeedService } from './seed.service.js';
import { ContentModule } from '../content/content.module.js';

@Module({ imports: [AuthModule, ContentModule], controllers: [AdminController], providers: [AdminService, SeedService], exports: [AdminService] })
export class AdminModule {}
