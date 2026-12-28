import type { Server } from 'node:http';

/** How much longer than announced the API keeps an idle connection open. */
export const KEEP_ALIVE_GRACE_MS = 30_000;

/**
 * The web server keeps connections to the API and uses them again (M-199). The API announces 5 seconds
 * and Node closes an idle one a second after that. When the API is busy computing for a few seconds just
 * then, it wakes up, sees the time has passed and closes a connection on which a request is already
 * waiting: the member gets an error. With this grace the web server, which leaves after 4 seconds, is
 * always the one that closes.
 */
export function outwaitClients(server: Server): void {
  server.keepAliveTimeoutBuffer = KEEP_ALIVE_GRACE_MS;
}
