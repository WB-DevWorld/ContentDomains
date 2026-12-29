import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { DatabaseService } from '../dist/database.js';

/** A connection that breaks: it tells its listeners, and answers nothing any more. */
class Connection extends EventEmitter {
  said: string[] = []; released: unknown[] = []; broken = false;
  async query(sql: string) {
    this.said.push(sql);
    if (this.broken) throw new Error('Client has encountered a connection error and is not queryable');
    return { rows: [], rowCount: 0 };
  }
  release(destroy?: unknown) { this.released.push(destroy); }
  break() { this.broken = true; this.emit('error', new Error('terminating connection due to administrator command')); }
}
function bench() {
  process.env.DATABASE_URL ??= 'postgresql://nobody@127.0.0.1:1/none';
  const db = new DatabaseService(); const connection = new Connection();
  (db.pool as unknown as { connect: () => Promise<Connection> }).connect = async () => connection;
  return { db, connection };
}

test('a database that restarts during a transaction fails that request, not the program', async () => {
  const { db, connection } = bench();
  await assert.rejects(db.transaction(async () => { connection.break(); throw new Error('the query that was running'); }), /the query that was running/);
  assert.deepEqual(connection.released, [true], 'the broken connection is thrown away');
  connection.break();
});

test('a transaction that fails by itself is rolled back and its connection is used again', async () => {
  const { db, connection } = bench();
  await assert.rejects(db.transaction(async () => { throw new Error('refused'); }), /refused/);
  assert.deepEqual(connection.said, ['BEGIN', 'ROLLBACK']);
  await db.transaction(async (client) => client.query('SELECT 1'));
  assert.deepEqual(connection.said.slice(2), ['BEGIN', 'SELECT 1', 'COMMIT']);
  assert.deepEqual(connection.released, [false, false]);
  assert.equal(connection.listenerCount('error'), 0);
});
