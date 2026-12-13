import { Module } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { InvitesController, InvitesService } from './invites.js';
import { ReferralsController, ReferralsService } from './referrals.js';
import { AuthController } from './auth.controller.js';
import { DatabaseModule } from '../database.js';

@Module({ imports: [DatabaseModule], providers: [AuthService, InvitesService, ReferralsService], controllers: [AuthController, InvitesController, ReferralsController], exports: [AuthService] })
export class AuthModule {}
