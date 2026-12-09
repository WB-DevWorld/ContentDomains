import { Module } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { DatabaseModule } from '../database.js';

@Module({ imports: [DatabaseModule], providers: [AuthService], controllers: [AuthController], exports: [AuthService] })
export class AuthModule {}
