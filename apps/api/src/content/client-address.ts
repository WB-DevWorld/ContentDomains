import { isIP } from 'node:net';
import type { LoginBudgetRequest } from '../auth/login-budget.js';

/**
 * The same trust rule as the sign-in budget (`loginBudgets` in auth/login-budget.ts):
 * CF-Connecting-IP identifies the visitor only when the deployment opts in with
 * AUTH_TRUST_CF_CONNECTING_IP=true, because Cloudflare overwrites that header and every
 * request then arrives through it. Otherwise the socket address is used. X-Forwarded-For
 * is never read: any client can set it, so it cannot key a per-address budget.
 */
export function trustCloudflareClientIp(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.AUTH_TRUST_CF_CONNECTING_IP === 'true';
}

export function clientAddress(req: LoginBudgetRequest, trustCloudflare: boolean): string {
  const socket = req.socket?.remoteAddress ?? 'unknown';
  if (!trustCloudflare) return socket;
  const supplied = req.headers['cf-connecting-ip'];
  const edge = typeof supplied === 'string' ? supplied.trim() : '';
  return isIP(edge) ? edge : socket;
}
