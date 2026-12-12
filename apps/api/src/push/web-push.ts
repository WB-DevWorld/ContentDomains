/**
 * Web push without a dependency (M-061): VAPID identity (RFC 8292) and message
 * encryption with aes128gcm (RFC 8188, RFC 8291), using Node's crypto only.
 */
import { createCipheriv, createECDH, createHmac, createPrivateKey, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';

const b64u = (value: Buffer) => value.toString('base64url');

export type PushIdentity = { publicKey: string; privateKey: KeyObject; subject: string };
export type PushTarget = { endpoint: string; p256dh: string; auth: string };

/** A new P-256 key pair: the public key as 65 raw bytes (base64url) and the private key as PKCS#8 PEM. */
export function newIdentityKeys() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  return { publicKey: b64u(raw), privateKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString() };
}

export function identityFrom(publicKey: string, privateKeyPem: string, subject: string): PushIdentity {
  return { publicKey, privateKey: createPrivateKey(privateKeyPem), subject };
}

/** Only the browser vendors' push services are contacted, never an address a client invents. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^[a-z0-9-]+\.push\.apple\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/];
export function allowedEndpoint(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && PUSH_HOSTS.some(host => host.test(url.hostname)) && value.length <= 1000;
  } catch { return false; }
}

export function vapidHeader(identity: PushIdentity, endpoint: string, now = Date.now()) {
  const audience = new URL(endpoint).origin;
  const header = b64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(Buffer.from(JSON.stringify({ aud: audience, exp: Math.floor(now / 1000) + 12 * 60 * 60, sub: identity.subject })));
  const signature = sign('sha256', Buffer.from(header + '.' + claims), { key: identity.privateKey, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${header}.${claims}.${b64u(signature)}, k=${identity.publicKey}`;
}

const hmac = (key: Buffer, data: Buffer) => createHmac('sha256', key).update(data).digest();

/** Encrypts one push message for a browser (a single aes128gcm record). */
export function encryptPayload(target: Pick<PushTarget, 'p256dh' | 'auth'>, plaintext: Buffer, options: { salt?: Buffer; serverKeys?: { privateKey: Buffer } } = {}) {
  const uaPublic = Buffer.from(target.p256dh, 'base64url');
  const authSecret = Buffer.from(target.auth, 'base64url');
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length < 16) throw new Error('Invalid push subscription keys');
  const ecdh = createECDH('prime256v1');
  if (options.serverKeys) ecdh.setPrivateKey(options.serverKeys.privateKey); else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);
  const prkKey = hmac(authSecret, shared);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]));
  const salt = options.salt ?? randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])])).subarray(0, 12);
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([plaintext, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, body]);
}

export type PushResult = 'sent' | 'gone' | 'failed';

export async function sendPush(identity: PushIdentity, target: PushTarget, message: unknown, fetchImpl: typeof fetch = fetch): Promise<PushResult> {
  if (!allowedEndpoint(target.endpoint)) return 'gone';
  const body = encryptPayload(target, Buffer.from(JSON.stringify(message)));
  try {
    const response = await fetchImpl(target.endpoint, {
      method: 'POST',
      headers: { Authorization: vapidHeader(identity, target.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal' },
      body: new Uint8Array(body),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404 || response.status === 410) return 'gone';
    return response.ok ? 'sent' : 'failed';
  } catch { return 'failed'; }
}
