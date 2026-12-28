// Runs a program on one of the three servers at a time (M-217):
//   node one-at-a-time.mjs node dist/worker.js
// The worker's timed rounds ask payment providers and send messages. Rows protect them, but nobody
// has shown that three workers side by side are right, so one works and two wait. Whoever holds a
// PostgreSQL advisory lock works. The lock belongs to a database connection: when that server, its
// connection or the main database is lost, the lock is free and a waiting server takes over.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const LOCK = 1835627632; // migrations use ...631
const LOOK_EVERY = 3000, ANSWER_WITHIN = 8000;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const say = (event, more = {}) => process.stdout.write(JSON.stringify({ time: new Date().toISOString(), level: 'info', event, server: process.env.HOSTNAME, ...more }) + '\n');

/** One turn: wait for the lock, run the program while it is held, stop the program when it is lost. */
export async function turn({ connect, start, stopping, every = LOOK_EVERY }) {
  const client = await connect();
  let lost = false;
  client.on('error', () => { lost = true; });
  client.on('end', () => { lost = true; });
  try {
    while (!stopping()) {
      if ((await client.query('SELECT pg_try_advisory_lock($1) AS mine', [LOCK])).rows[0].mine) break;
      await wait(every);
    }
    if (stopping()) return null;
    const child = start();
    let over = false;
    const ended = new Promise((resolve) => child.once('exit', (code, signal) => { over = true; resolve({ code, signal }); }));
    while (!over) {
      await Promise.race([ended, wait(every)]);
      if (over) break;
      if (!lost) await client.query('SELECT 1').catch(() => { lost = true; });
      if (lost || stopping()) {
        child.kill('SIGTERM');
        // Lost: another server may start now, so this one gets 20 s. Stopping: Compose sets the limit.
        const hard = lost ? setTimeout(() => child.kill('SIGKILL'), 20_000) : null;
        await ended;
        if (hard) clearTimeout(hard);
      }
    }
    const result = await ended;
    return { ...result, lost };
  } finally { await Promise.race([client.end().catch(() => undefined), wait(2000)]); }
}

async function main() {
  const { Client } = createRequire(new URL('../apps/api/package.json', import.meta.url))('pg');
  const [program, ...args] = process.argv.slice(2);
  if (!program) throw new Error('usage: one-at-a-time.mjs <program> [arguments]');
  let stopped = false;
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { stopped = true; });
  const connect = async () => {
    const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, query_timeout: ANSWER_WITHIN, keepAlive: true });
    client.on('error', () => undefined);
    await client.connect();
    return client;
  };
  say('waiting_for_turn');
  while (!stopped) {
    let result;
    try {
      result = await turn({ connect, stopping: () => stopped, start: () => { say('turn_started'); return spawn(program, args, { stdio: 'inherit' }); } });
    } catch (error) { say('turn_not_possible', { reason: error.code ?? error.name }); await wait(LOOK_EVERY); continue; }
    if (!result) break;
    say('turn_ended', result);
    // It ended by itself: leave as it did, and Compose starts this again.
    if (!result.lost && !stopped) process.exit(result.code ?? 1);
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
