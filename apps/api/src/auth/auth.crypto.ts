import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');
export const hash = (value: string): string => createHash('sha256').update(value).digest('hex');
export const pkceChallenge = (verifier: string): string => createHash('sha256').update(verifier).digest('base64url');
export const csrfToken = (sessionToken: string, key: Buffer): string =>
  createHmac('sha256', key).update('matlao:csrf:' + sessionToken).digest('base64url');
/**
 * The same, with the account it was given for when that is not simply the person's own (M-146). Somebody whose
 * profile became an organisation's page has a new own account (M-241), so from then on that one is named too.
 * The two are marked apart, because the page kept the ID that was the person's own.
 */
export const accountCsrfToken = (sessionToken: string, key: Buffer, activeAccount: string, ownAccount: string, ownIsNew: boolean): string =>
  csrfToken(sessionToken, key) + (activeAccount === ownAccount && !ownIsNew ? '' :
    '.' + createHmac('sha256', key).update((activeAccount === ownAccount ? 'matlao:csrf-own:' : 'matlao:csrf-account:') + sessionToken + ':' + activeAccount).digest('base64url'));

export function equalSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Purpose-bound authenticated encryption. Values must never be logged. */
export function seal(value: string, key: Buffer, purpose: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('matlao:' + purpose));
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), ciphertext.toString('base64url'), cipher.getAuthTag().toString('base64url')].join('.');
}
export function unseal(value: string, key: Buffer, purpose: string): string {
  const [version, iv, ciphertext, tag, extra] = value.split('.');
  if (version !== 'v1' || !iv || !ciphertext || !tag || extra !== undefined) throw new Error('Invalid encrypted value');
  const nonce = Buffer.from(iv, 'base64url');
  const mac = Buffer.from(tag, 'base64url');
  if (nonce.length !== 12 || mac.length !== 16) throw new Error('Invalid encrypted value');
  const decipher = createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAAD(Buffer.from('matlao:' + purpose));
  decipher.setAuthTag(mac);
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
}

export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048 || !value.startsWith('/') ||
      value.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(value) ||
      /%(?:2f|5c|0[0-9a-f]|7f)/i.test(value)) return '/';
  try {
    const url = new URL(value, 'https://matlao.invalid');
    // Removing dot segments can leave '//host', which a browser reads as another site.
    if (url.origin !== 'https://matlao.invalid' || url.pathname.startsWith('//') || url.pathname.startsWith('/api/auth')) return '/';
    return url.pathname + url.search + url.hash;
  } catch { return '/'; }
}

export function cookieValue(header: string | string[] | undefined, name: string): string | undefined {
  if (typeof header !== 'string' || header.length > 16384) return undefined;
  const values = header.split(';').map(x => x.trim()).filter(x => x.startsWith(name + '='));
  if (values.length !== 1) return undefined;
  const value = values[0]!.slice(name.length + 1);
  return /^[A-Za-z0-9_-]{32,128}$/.test(value) ? value : undefined;
}
export const sessionCookieName = (secure: boolean): string => secure ? '__Host-matlao_session' : 'matlao_session';
// Set when a person signs out of Matlao, so the next sign-in asks AccessLobby for the password.
export const signedOutCookieName = (secure: boolean): string => secure ? '__Host-matlao_signed_out' : 'matlao_signed_out';
export const SIGNED_OUT_SECONDS = 30 * 86400 + 3600;
export const flowCookieName = (state: string): string => 'matlao_oidc_' + state.slice(0, 16);
export function cookie(name: string, value: string, secure: boolean, maxAgeSeconds: number, path = '/'): string {
  return name + '=' + value + '; Path=' + path + '; Max-Age=' + Math.max(0, Math.floor(maxAgeSeconds)) +
    '; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : '');
}
