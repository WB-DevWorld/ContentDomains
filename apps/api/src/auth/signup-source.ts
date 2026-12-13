import { randomUUID } from 'node:crypto';
import type { SqlClient } from '../database.js';

/**
 * Member referral links and sign-up sources (M-090).
 *
 * The web app remembers the last tagged link a visitor arrived by (a member's `?ref=` key, an
 * invite code on /join/, or utm_source/utm_medium/utm_campaign) in a first-party cookie,
 * `matlao_src`, for 30 days. When that visitor creates a Matlao account, the source is stored
 * once in signup_sources and the cookie is cleared. Nothing here pays or grants anything: reward
 * rules wait for the owner.
 */
export const SOURCE_COOKIE = 'matlao_src';
export const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const KEY = /^[A-HJ-NP-Z2-9]{8}$/;
export const INVITE = /^[A-HJ-NP-Z2-9]{10}$/;
const TAG = /^[A-Za-z0-9 ._+-]{1,64}$/;

export type SignupSource = { ref: string | null; invite: string | null; utmSource: string | null; utmMedium: string | null; utmCampaign: string | null; landingPath: string | null };

function tag(value: string | null): string | null {
  const text = (value ?? '').trim().toLowerCase();
  return TAG.test(text) ? text : null;
}

/** Reads the `matlao_src` cookie the web app writes. Anything malformed is ignored, never trusted. */
export function parseSourceCookie(header: string | string[] | undefined): SignupSource | null {
  if (typeof header !== 'string' || header.length > 16384) return null;
  const raw = header.split(';').map((x) => x.trim()).find((x) => x.startsWith(SOURCE_COOKIE + '='))?.slice(SOURCE_COOKIE.length + 1);
  if (!raw || raw.length > 600) return null;
  let params: URLSearchParams;
  try { params = new URLSearchParams(decodeURIComponent(raw)); } catch { return null; }
  const ref = (params.get('ref') ?? '').toUpperCase();
  const invite = (params.get('code') ?? '').toUpperCase().replace(/[\s-]/g, '');
  const path = params.get('lp') ?? '';
  const source: SignupSource = {
    ref: KEY.test(ref) ? ref : null,
    invite: INVITE.test(invite) ? invite : null,
    utmSource: tag(params.get('us')),
    utmMedium: tag(params.get('um')),
    utmCampaign: tag(params.get('uc')),
    landingPath: /^\/(?!\/)[A-Za-z0-9/_.-]{0,199}$/.test(path) ? path : null,
  };
  return Object.values(source).some(Boolean) ? source : null;
}

/** Clears the source cookie once an account has been created from it. Readable by the web app, so not HttpOnly. */
export function clearSourceCookie(secure: boolean): string {
  return SOURCE_COOKIE + '=; Path=/; Max-Age=0; SameSite=Lax' + (secure ? '; Secure' : '');
}

/**
 * Records where a brand-new account came from, inside the sign-up transaction. An invite code
 * that was spent wins; then a member's link; then a tagged campaign; otherwise "direct". A
 * member's own key never credits them for their own account.
 */
export async function recordSignupSource(client: SqlClient, accountId: string, inviteId: string | null, source: SignupSource | null) {
  let referrer: string | null = null;
  let via: 'invite' | 'member_link' | 'campaign' | 'direct' = 'direct';
  if (inviteId) {
    referrer = (await client.query<{ account_id: string }>(
      'SELECT i.account_id FROM invite_codes c JOIN identities i ON i.id=c.inviter_identity_id WHERE c.id=$1', [inviteId])).rows[0]?.account_id ?? null;
    via = 'invite';
  } else if (source?.ref) {
    referrer = (await client.query<{ account_id: string }>('SELECT account_id FROM referral_keys WHERE key=$1', [source.ref])).rows[0]?.account_id ?? null;
    if (referrer === accountId) referrer = null;
    if (referrer) via = 'member_link';
  }
  if (via === 'direct' && source?.utmSource) via = 'campaign';
  await client.query(
    'INSERT INTO signup_sources(id,account_id,via,invite_code_id,referrer_account_id,utm_source,utm_medium,utm_campaign,landing_path) ' +
    'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING',
    [randomUUID(), accountId, via, inviteId, referrer, source?.utmSource ?? null, source?.utmMedium ?? null, source?.utmCampaign ?? null, source?.landingPath ?? null]);
}

