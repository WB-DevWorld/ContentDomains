import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';
import { SeedService } from './seed.service.js';
import { TestDataService } from './test-data/test-data.service.js';
import { UsersService } from './users.service.js';
import { StaffRequestsService } from './staff-requests.js';
import { ContentReviewsService } from './content-reviews.js';
import { AiKeysService } from './ai-keys.service.js';
import { ResearchController } from './research.controller.js';
import { ResearchService } from './research.service.js';
import { ContentModule } from '../content/content.module.js';
import { PlacesAdminController } from '../places/places-admin.controller.js';
import { PlacesAdminService } from '../places/places-admin.service.js';

@Module({ imports: [AuthModule, ContentModule], controllers: [AdminController, ResearchController, PlacesAdminController], providers: [AdminService, PlacesAdminService, SeedService, TestDataService, ResearchService, UsersService, StaffRequestsService, AiKeysService, ContentReviewsService], exports: [AdminService] })
export class AdminModule {}
