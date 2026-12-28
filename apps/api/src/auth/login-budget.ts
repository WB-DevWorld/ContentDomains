import { isIP } from 'node:net';
import { addressGroup } from '../content/client-address.js';

export interface LoginBudgetRequest {
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

export interface LoginBudget { scope: 'client' | 'all'; key: string; limit: number }

/** Sign-in starts allowed per client address and minute when the edge supplies a trusted address. */
export const CLIENT_LOGIN_LIMIT = 30;
/** Sign-in starts allowed per connecting socket and minute when no trusted address is configured. */
export const SOCKET_LOGIN_LIMIT = 100;
/** Backstop for all sign-in starts together, so the state table stays bounded. */
export const GLOBAL_LOGIN_LIMIT = 2000;

/**
 * Behind the web container every request shares one socket address, so a per-socket budget
 * is one budget for everybody. When the deployment is reachable only through Cloudflare
 * (tunnel plus Access), Cloudflare overwrites CF-Connecting-IP and it identifies the visitor.
 * Without that explicit trust the actual socket is used, as before. Each purpose counts apart,
 * so a busy waitlist never uses up the sign-ins.
 */
export function loginBudgets(req: LoginBudgetRequest, trustCloudflareClientIp: boolean, minute: number, purpose: 'login' | 'waitlist' = 'login'): LoginBudget[] {
  const socket = req.socket?.remoteAddress ?? 'unknown';
  const supplied = req.headers['cf-connecting-ip'];
  const edge = typeof supplied === 'string' ? supplied.trim() : '';
  const client = trustCloudflareClientIp && isIP(edge)
    ? { key: purpose + ':edge:' + addressGroup(edge) + ':' + minute, limit: CLIENT_LOGIN_LIMIT }
    : { key: purpose + ':' + socket + ':' + minute, limit: SOCKET_LOGIN_LIMIT };
  return [
    { scope: 'client', ...client },
    { scope: 'all', key: purpose + ':all:' + minute, limit: GLOBAL_LOGIN_LIMIT },
  ];
}
