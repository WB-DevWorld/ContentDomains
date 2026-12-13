import { Module } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { InvitesController, InvitesService } from './invites.js';
import { AuthController } from './auth.controller.js';
import { DatabaseModule } from '../database.js';

@Module({ imports: [DatabaseModule], providers: [AuthService, InvitesService], controllers: [AuthController, InvitesController], exports: [AuthService] })
export class AuthModule {}
