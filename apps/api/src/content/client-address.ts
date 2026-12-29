import { isIP } from 'node:net';
import type { LoginBudgetRequest } from '../auth/login-budget.js';

/**
 * The same trust rule as the sign-in budget (`loginBudgets` in auth/login-budget.ts):
 * CF-Connecting-IP identifies the visitor only when the deployment opts in with
 * AUTH_TRUST_CF_CONNECTING_IP=true, because Cloudflare overwrites that header and every
 * request then arrives through it. Otherwise the socket address is used. X-Forwarded-For
 * is never read: any client can set it, so it cannot key a per-address budget.
 * Without the opt-in all visitors share the web container's address, so the tighter limits per
 * connection (M-193: waitlist, paid clicks, guest views) are left out rather than shared by everyone.
 */
export function trustCloudflareClientIp(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.AUTH_TRUST_CF_CONNECTING_IP === 'true';
}

/**
 * The address a budget counts by. One home or phone holds a whole IPv6 /64 and changes address
 * inside it by itself, so IPv6 counts by its first 64 bits. An IPv4 address stays as it is,
 * also when it is written the IPv6 way (::ffff:203.0.113.7).
 */
export function addressGroup(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1]!;
  const plain = address.split('%')[0]!;
  if (isIP(plain) !== 6) return address;
  // The URL parser writes every form of one address the same way.
  const [head = '', tail] = new URL(`http://[${plain}]/`).hostname.slice(1, -1).split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  return full.slice(0, 4).join(':') + '::/64';
}

export function clientAddress(req: LoginBudgetRequest, trustCloudflare: boolean): string {
  const socket = req.socket?.remoteAddress ?? 'unknown';
  if (!trustCloudflare) return socket;
  const supplied = req.headers['cf-connecting-ip'];
  const edge = typeof supplied === 'string' ? supplied.trim() : '';
  return isIP(edge) ? edge : socket;
}
