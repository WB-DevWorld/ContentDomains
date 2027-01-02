// Starts everything a journey needs: the built API, worker and web app exactly as they run on a
// server, the stand-in sign-in and the stand-in file store. Playwright runs this file and stops
// it at the end. The database must exist already (see README.md).
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startAccessLobby } from './accesslobby.mjs';
import { BUCKET, startFront } from './front.mjs';
import { API_PORT, FRONT_PORT, LOBBY_PORT, ORIGIN, WEB_PORT } from './ports.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const databaseUrl = process.env.DATABASE_URL;
const address = databaseUrl && new URL(databaseUrl);
// These tests write people, posts and bookings. They must never reach a shared database.
if (!address || address.search || !['localhost', '127.0.0.1'].includes(address.hostname)) throw new Error('DATABASE_URL must point at a throwaway database on this machine, with nothing after the name.');

const standalone = root + 'apps/web/.next/standalone/apps/web/';
if (!existsSync(standalone + 'server.js') || !existsSync(root + 'apps/api/dist/main.js')) throw new Error('Build first: see tests/journeys/README.md.');
// The web image copies these beside the server (ops/Dockerfile.web).
cpSync(root + 'apps/web/.next/static', standalone + '.next/static', { recursive: true });
cpSync(root + 'apps/web/public', standalone + 'public', { recursive: true });

// The worker downloads the world's place names once a week. A finished run tells it not to here.
const { Client } = createRequire(root + 'apps/api/package.json')('pg');
const database = new Client({ connectionString: databaseUrl });
await database.connect();
await database.query("INSERT INTO place_import_runs(id,status,countries) SELECT gen_random_uuid(),'discarded','{GH}' WHERE NOT EXISTS (SELECT 1 FROM place_import_runs WHERE created_at>now()-interval '1 day' AND status='discarded')");
await database.end();

const clientId = 'matlao-journeys';
const lobby = await startAccessLobby({ port: LOBBY_PORT, clientId, callback: ORIGIN + '/api/auth/callback' });

// Only these settings reach the app, so nothing set on the machine changes a result.
const base = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR ?? '/tmp' };
const server = {
  ...base, NODE_ENV: 'test', APP_ORIGIN: ORIGIN, DATABASE_URL: databaseUrl, PORT: String(API_PORT),
  AUTH_MODE: 'accesslobby', ACCESSLOBBY_ISSUER: lobby.issuer, ACCESSLOBBY_API_URL: lobby.apiUrl, ACCESSLOBBY_CLIENT_ID: clientId,
  // Only https links are ever offered; no journey follows this one.
  ACCESSLOBBY_ACCOUNT_URL: 'https://accesslobby.invalid/account',
  AUTH_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  // As behind Cloudflare: a journey says with cf-ipcountry where somebody connects from (M-218).
  AUTH_TRUST_CF_CONNECTING_IP: 'true',
  B2_ENDPOINT: ORIGIN, B2_REGION: 'local', B2_BUCKET: BUCKET, B2_ACCESS_KEY_ID: 'journeys', B2_SECRET_ACCESS_KEY: 'journeys',
  // Labelled simulated payments, which the server refuses on matlao.com (M-056).
  MATLAO_ORGANIZATIONS: 'true', MATLAO_BILLING_MODE: 'simulate', WORKER_POLL_MS: '250',
};
let stopping = false;
const children = [
  ['api', root + 'apps/api', ['dist/main.js'], server],
  ['worker', root + 'apps/api', ['dist/worker.js'], server],
  // As ops/compose.yml: without the API's address the pages would come without their content (M-175).
  ['web', standalone, ['server.js'], { ...base, NODE_ENV: 'production', PORT: String(WEB_PORT), HOSTNAME: '127.0.0.1', INTERNAL_API_ORIGIN: `http://127.0.0.1:${API_PORT}` }],
].map(([name, cwd, args, env]) => {
  const child = spawn(process.execPath, args, { cwd, env, stdio: 'inherit' });
  child.on('exit', code => { if (!stopping) { process.stderr.write(`The ${name} stopped (${code}).\n`); stop(1); } });
  return child;
});
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  setTimeout(() => process.exit(code), 1500);
}
process.on('SIGTERM', () => stop());
process.on('SIGINT', () => stop());

// Open the front door only when there is something behind it.
for (let attempt = 0; attempt < 120; attempt++) {
  if (await fetch(`http://127.0.0.1:${API_PORT}/api/health/ready`).then(r => r.ok, () => false)) break;
  await new Promise(resolve => setTimeout(resolve, 250));
}
await startFront({ port: FRONT_PORT, webPort: WEB_PORT });
