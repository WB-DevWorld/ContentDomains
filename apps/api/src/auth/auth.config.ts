import { isStagingOrigin } from '../billing/woocommerce.js';
export interface AuthConfig {
  inviteOnly: boolean;
  invitesPerMember: number;
  origin: string;
  issuer: string;
  apiUrl: string;
  clientId: string;
  clientSecret?: string;
  encryptionKey: Buffer;
  sessionSeconds: number;
  /** Staff powers last this long after the person last entered their password (M-045). */
  staffSessionSeconds: number;
  /** Sensitive actions need a password entry this recent (M-045). */
  reauthSeconds: number;
  sessionRenewalEnabled: boolean;
  trustCloudflareClientIp: boolean;
  secureCookies: boolean;
  callbackUrl: string;
  signedOutUrl: string;
}

export class AuthConfigurationError extends Error {
  constructor(readonly setting: string) {
    super('Authentication configuration is missing or invalid: ' + setting);
  }
}

const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
function endpoint(value: string | undefined, name: string, production: boolean, originOnly = false): string {
  if (!value) throw new AuthConfigurationError(name);
  let url: URL;
  try { url = new URL(value); } catch { throw new AuthConfigurationError(name); }
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && !production && loopback.has(url.hostname))) ||
      (originOnly && url.pathname !== '/')) throw new AuthConfigurationError(name);
  return originOnly ? url.origin : url.href.replace(/\/+$/, '');
}

/** There is no local-owner, password, fixture-user or automatic fallback mode. */
export function readAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  if (env.AUTH_MODE !== 'accesslobby') throw new AuthConfigurationError('AUTH_MODE');
  if (!['production', 'development', 'test'].includes(env.NODE_ENV ?? '')) throw new AuthConfigurationError('NODE_ENV');
  const production = env.NODE_ENV === 'production';
  const origin = endpoint(env.APP_ORIGIN, 'APP_ORIGIN', production, true);
  const issuer = endpoint(env.ACCESSLOBBY_ISSUER, 'ACCESSLOBBY_ISSUER', production);
  const apiUrl = endpoint(env.ACCESSLOBBY_API_URL, 'ACCESSLOBBY_API_URL', production);
  const clientId = env.ACCESSLOBBY_CLIENT_ID?.trim();
  if (!clientId || !/^[a-zA-Z0-9._-]{1,128}$/.test(clientId)) throw new AuthConfigurationError('ACCESSLOBBY_CLIENT_ID');
  const secret = env.AUTH_ENCRYPTION_KEY ?? '';
  if (!/^[A-Za-z0-9+/]{43}=$/.test(secret)) throw new AuthConfigurationError('AUTH_ENCRYPTION_KEY');
  const encryptionKey = Buffer.from(secret, 'base64');
  if (encryptionKey.length !== 32 || encryptionKey.toString('base64') !== secret) throw new AuthConfigurationError('AUTH_ENCRYPTION_KEY');
  // Members may stay signed in for up to 30 days (M-045). The longer limit only has an effect
  // with renewal on, because without it the session ends with AccessLobby's short-lived tokens.
  const sessionSeconds = Number(env.SESSION_LIFETIME_SECONDS ?? '3600');
  if (!Number.isInteger(sessionSeconds) || sessionSeconds < 60 || sessionSeconds > 30 * 86400) {
    throw new AuthConfigurationError('SESSION_LIFETIME_SECONDS');
  }
  const staffSessionSeconds = Number(env.STAFF_SESSION_LIFETIME_SECONDS ?? '3600');
  // Staff sessions end after at most an hour. On a staging origin only (never matlao.com),
  // the owner allowed up to 8 hours so testers are not signed out hourly (13 Dec 2026).
  const staffLimit = isStagingOrigin(env) ? 8 * 3600 : 3600;
  if (!Number.isInteger(staffSessionSeconds) || staffSessionSeconds < 60 || staffSessionSeconds > staffLimit) {
    throw new AuthConfigurationError('STAFF_SESSION_LIFETIME_SECONDS');
  }
  const reauthSeconds = Number(env.REAUTH_MAX_AGE_SECONDS ?? '900');
  if (!Number.isInteger(reauthSeconds) || reauthSeconds < 60 || reauthSeconds > 3600) {
    throw new AuthConfigurationError('REAUTH_MAX_AGE_SECONDS');
  }
  // Enable only after this public client's online refresh rotation/replay policy
  // has been qualified. Issuer discovery alone does not establish that policy.
  const renewal = env.ACCESSLOBBY_SESSION_RENEWAL_ENABLED ?? 'false';
  if (!['true', 'false'].includes(renewal)) throw new AuthConfigurationError('ACCESSLOBBY_SESSION_RENEWAL_ENABLED');
  // Set true only when every request reaches Matlao through Cloudflare, which overwrites this header.
  const trustEdge = env.AUTH_TRUST_CF_CONNECTING_IP ?? 'false';
  if (!['true', 'false'].includes(trustEdge)) throw new AuthConfigurationError('AUTH_TRUST_CF_CONNECTING_IP');
  // Invite-only opening (M-066): new people need an invite code; existing members never do.
  const signupMode = env.MATLAO_SIGNUP_MODE ?? 'open';
  if (!['open', 'invite'].includes(signupMode)) throw new AuthConfigurationError('MATLAO_SIGNUP_MODE');
  const invitesPerMember = Number(env.MATLAO_INVITES_PER_MEMBER ?? '3');
  if (!Number.isInteger(invitesPerMember) || invitesPerMember < 0 || invitesPerMember > 20) throw new AuthConfigurationError('MATLAO_INVITES_PER_MEMBER');
  return {
    inviteOnly: signupMode === 'invite', invitesPerMember,
    origin, issuer, apiUrl, clientId, encryptionKey, sessionSeconds, staffSessionSeconds, reauthSeconds, sessionRenewalEnabled: renewal === 'true',
    trustCloudflareClientIp: trustEdge === 'true',
    clientSecret: env.ACCESSLOBBY_CLIENT_SECRET || undefined,
    secureCookies: new URL(origin).protocol === 'https:',
    callbackUrl: origin + '/api/auth/callback',
    signedOutUrl: origin + '/',
  };
}
