import type { Server } from 'node:http';

/** How much longer than the announced 5 seconds the API keeps an idle connection open. */
export const KEEP_ALIVE_GRACE_MS = 3_600_000;

/**
 * The web server keeps up to 64 idle connections to the API and uses them again (M-199). Its proxy sets no
 * time of its own, so the API is the one that closes them, by default after about 6 seconds. When the
 * API is busy computing for a few seconds just then, it wakes up, sees the time has passed and closes a
 * connection on which a request is already waiting: the member gets an error. After an hour without
 * use that is no longer a real chance.
 *
 * Stopping is not held up: from then on a connection closes as soon as its answer is out.
 */
export function outwaitClients(server: Server): void {
  server.keepAliveTimeoutBuffer = KEEP_ALIVE_GRACE_MS;
  const closeSoon = () => { server.keepAliveTimeout = 1; server.keepAliveTimeoutBuffer = 0; };
  process.once('SIGTERM', closeSoon);
  process.once('SIGINT', closeSoon);
}
