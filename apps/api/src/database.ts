import { Global, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';

export type Rows<T> = { rows: T[]; rowCount: number | null };
export interface SqlClient { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<Rows<T>>; }

@Injectable()
export class DatabaseService implements OnModuleDestroy, SqlClient {
  readonly pool: pg.Pool;
  readonly orm: ReturnType<typeof drizzle>;
  constructor() {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
    this.pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: Math.min(50, Math.max(2, Number.parseInt(process.env.DATABASE_POOL_MAX ?? '', 10) || 20)), connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000, statement_timeout: 15000, idle_in_transaction_session_timeout: 60000 });
    this.pool.on('error', () => process.stderr.write('Database connection error\n'));
    this.orm = drizzle(this.pool);
  }
  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<Rows<T>> {
    const result = await this.pool.query(sql, params);
    return { rows: result.rows as T[], rowCount: result.rowCount };
  }
  async transaction<T>(fn: (client: SqlClient) => Promise<T>): Promise<T> {
    const connection = await this.pool.connect();
    try {
      await connection.query('BEGIN');
      const result = await fn({ query: async <R>(sql: string, params: unknown[] = []) => {
        const r = await connection.query(sql, params);
        return { rows: r.rows as R[], rowCount: r.rowCount };
      } });
      await connection.query('COMMIT');
      return result;
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally { connection.release(); }
  }
  async onModuleDestroy() { await this.pool.end(); }
}
@Global()
@Module({ providers: [DatabaseService], exports: [DatabaseService] })
export class DatabaseModule {}

