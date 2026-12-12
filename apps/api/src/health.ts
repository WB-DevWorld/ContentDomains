import { Controller, Get, Res, Module } from '@nestjs/common';
import type { Response } from 'express';
import { DatabaseService } from './database.js';
import { readdirSync } from 'node:fs';

const requiredMigrations = readdirSync(new URL('../migrations/', import.meta.url)).filter(name => /^\d+.*\.sql$/.test(name));

@Controller('health')
export class HealthController {
  constructor(private readonly db: DatabaseService) {}
  @Get('live') live() { return {status:'ok',revision:process.env.APP_REVISION || 'development'}; }
  @Get('ready') async ready(@Res() res:Response) {
    try {
      const applied = await this.db.query<{name:string}>('SELECT name FROM schema_migrations');
      if (!requiredMigrations.every(name => applied.rows.some(row => row.name === name))) {
        return res.status(503).json({status:'not_ready'});
      }
      return res.status(200).json({status:'ready',revision:process.env.APP_REVISION || 'development'});
    } catch { return res.status(503).json({status:'not_ready'}); }
  }
}
@Module({controllers:[HealthController]})
export class HealthModule {}

