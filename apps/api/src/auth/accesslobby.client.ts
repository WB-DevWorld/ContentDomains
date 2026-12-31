import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import type { AuthConfig } from './auth.config.js';
import { pkceChallenge } from './auth.crypto.js';

export class ProviderUnavailable extends Error {}
/** `code` is AccessLobby's own error code when it gave one; `reference` its request ID, for support. */
export class ProviderRejected extends Error {
  constructor(message: string, readonly code?: string, readonly reference?: string) { super(message); }
  /** The person is suspended everywhere, said by AccessLobby itself. An ended session never means this. */
  get suspended(): boolean { return this.code === 'identity_suspended'; }
}
const rejected = (message: string, data: any): ProviderRejected => new ProviderRejected(message,
  typeof data?.error === 'string' && /^[a-z_]{1,64}$/.test(data.error) ? data.error : undefined,
  typeof data?.requestId === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(data.requestId) ? data.requestId : undefined);
interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
  grant_types_supported?: string[];
}
/** The name of somebody whose sign-in brings no name that others may see. */
export const NO_NAME = 'Matlao member';
/** Checked on the whole text, before it is cut, and past invisible characters and full-width signs. */
const holdsEmail = (value: string) => /[^\s@]@[^\s@]/.test(value.normalize('NFKC').replace(/\p{Cf}/gu, ''));
export interface VerifiedLogin {
  subject: string;
  sid: string;
  issuedAt: number;
  expiresAt: number;
  displayName: string;
  email?: string;
  /** False while a changed address waits for confirmation in AccessLobby. */
  emailVerified: boolean;
  accessToken: string;
  idToken: string;
  authTime?: number;
  refreshToken?: string;
  refreshExpiresAt?: number;
}
export interface RefreshBinding {
  subject: string;
  sid: string;
  nonce: string;
  issuedAt: number;
  authTime?: number;
}
export interface PersonAndReceipt {
  personId: string;
  receipt: string;
  expiresAt: number;
  checkAfterSeconds: number;
  offlineGraceSeconds: number;
}
export interface OrganizationMembership { id: string; name: string; role: 'owner' | 'administrator' | 'member'; suspended: boolean }
/** What the person chose to share with Matlao; `all` is an AccessLobby without that choice. */
export type OrganizationChoice = 'all' | 'not_chosen' | 'chosen' | 'none' | 'ended';
export interface SharedOrganizations { choice: OrganizationChoice; choicePath: string | null; organizations: OrganizationMembership[] }
/** True only when the sign-in used a password and nothing else. The token was verified when it was
 * stored. An AccessLobby that does not say how the person signed in gives false. */
export function passwordOnly(idToken: string): boolean {
  try {
    const { amr } = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'));
    return Array.isArray(amr) && amr.length === 1 && amr[0] === 'pwd';
  } catch { return false; }
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const integer = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x > 0;
const text = (x: unknown, max = 1024): x is string => typeof x === 'string' && x.length > 0 && x.length <= max;
const exactAudience = (aud: unknown, expected: string): boolean =>
  aud === expected || (Array.isArray(aud) && aud.length === 1 && aud[0] === expected);

export class AccessLobbyClient {
  private cached?: { document: Discovery; at: number };
  private keys?: ReturnType<typeof createRemoteJWKSet>;
  /** Asked again every 10 minutes, so an AccessLobby update needs no Matlao change. */
  private choiceUnsupportedUntil = 0;
  constructor(readonly config: AuthConfig) {}

  private async request(url: string, init: RequestInit = {}): Promise<{ response: Response; data: any }> {
    let response: Response;
    try {
      response = await fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(5000) });
    } catch { throw new ProviderUnavailable('Identity service unavailable'); }
    if (response.status >= 300 && response.status < 400) throw new ProviderUnavailable('Unexpected provider redirect');
    const reader = response.body?.getReader();
    if (!reader) throw new ProviderUnavailable('Invalid provider response');
    const parts: Uint8Array[] = [];
    let length = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        length += part.value.length;
        if (length > 65536) throw new ProviderUnavailable('Provider response exceeds limit');
        parts.push(part.value);
      }
      const data: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'));
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid response');
      return { response, data };
    } catch (e) {
      if (e instanceof ProviderUnavailable) throw e;
      throw new ProviderUnavailable('Invalid provider response');
    } finally { await reader.cancel().catch(() => undefined); }
  }

  async discovery(fresh = false): Promise<Discovery> {
    if (!fresh && this.cached && Date.now() - this.cached.at < 600000) return this.cached.document;
    const { response, data } = await this.request(this.config.issuer + '/.well-known/openid-configuration');
    if (!response.ok || data.issuer !== this.config.issuer) throw new ProviderUnavailable('Issuer discovery mismatch');
    const issuerOrigin = new URL(this.config.issuer).origin;
    for (const name of ['authorization_endpoint', 'token_endpoint', 'jwks_uri', 'end_session_endpoint']) {
      if (name === 'end_session_endpoint' && data[name] === undefined) continue;
      let url: URL;
      try { url = new URL(data[name]); } catch { throw new ProviderUnavailable('Invalid discovery endpoint'); }
      if (url.origin !== issuerOrigin || url.username || url.password || url.hash) throw new ProviderUnavailable('Unexpected discovery endpoint origin');
    }
    if (!Array.isArray(data.code_challenge_methods_supported) || !data.code_challenge_methods_supported.includes('S256')) {
      throw new ProviderUnavailable('PKCE S256 is unavailable');
    }
    if (!this.cached || this.cached.document.jwks_uri !== data.jwks_uri) {
      this.keys = createRemoteJWKSet(new URL(data.jwks_uri), { timeoutDuration: 5000, cooldownDuration: 30000 });
    }
    this.cached = { document: data as Discovery, at: Date.now() };
    return this.cached.document;
  }

  async authorizationUrl(state: string, nonce: string, verifier: string, signup: boolean, reauth = false, askPassword = false, silent = false, twoStep = false): Promise<string> {
    const discovery = await this.discovery(true);
    const url = new URL(discovery.authorization_endpoint);
    url.searchParams.set('client_id', this.config.clientId);
    url.searchParams.set('redirect_uri', this.config.callbackUrl);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid profile email');
    url.searchParams.set('state', state);
    url.searchParams.set('nonce', nonce);
    url.searchParams.set('code_challenge', pkceChallenge(verifier));
    url.searchParams.set('code_challenge_method', 'S256');
    if (signup) url.searchParams.set('prompt', 'create');
    // A password check: AccessLobby must ask again even when it still remembers the person.
    else if (reauth) { url.searchParams.set('prompt', 'login'); url.searchParams.set('max_age', '0'); }
    // After a sign-out: never let a remembered AccessLobby sign-in reopen the account silently.
    else if (askPassword) url.searchParams.set('prompt', 'login');
    // A quiet return after a session ran out: AccessLobby must not show any page (M-051).
    else if (silent) url.searchParams.set('prompt', 'none');
    // Opens the set-up of a code app, then comes back with kc_action_status (AccessLobby, 31 December 2026).
    if (twoStep) url.searchParams.set('kc_action', 'CONFIGURE_TOTP');
    return url.toString();
  }

  async exchange(code: string, verifier: string, nonce: string): Promise<VerifiedLogin> {
    const discovery = await this.discovery();
    const body = new URLSearchParams({
      grant_type: 'authorization_code', code, redirect_uri: this.config.callbackUrl, code_verifier: verifier,
    });
    const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
    if (this.config.clientSecret) {
      headers.authorization = 'Basic ' + Buffer.from(encodeURIComponent(this.config.clientId) + ':' +
        encodeURIComponent(this.config.clientSecret)).toString('base64');
    } else { body.set('client_id', this.config.clientId); }
    const requestedAt = Math.floor(Date.now() / 1000);
    const result = await this.request(discovery.token_endpoint, { method: 'POST', headers, body });
    if (result.response.status >= 500) throw new ProviderUnavailable('Token endpoint unavailable');
    if (!result.response.ok || !text(result.data.id_token, 16384) || !text(result.data.access_token, 16384) ||
        typeof result.data.token_type !== 'string' || result.data.token_type.toLowerCase() !== 'bearer') {
      throw new ProviderRejected('Token exchange rejected');
    }
    const login = await this.validateTokens(result.data.id_token, result.data.access_token, nonce);
    return { ...login, ...this.onlineRefreshCredential(result.data, requestedAt) };
  }

  async validateTokens(idToken: string, accessToken: string, nonce: string): Promise<VerifiedLogin> {
    return this.validateSignedTokens(idToken, accessToken, nonce);
  }

  /** Retain only an actually issued, bounded online credential on an opted-in
   * backend. It stays opaque; decoding it never establishes identity or expiry. */
  private onlineRefreshCredential(data: any, requestedAt: number): Pick<VerifiedLogin, 'refreshToken' | 'refreshExpiresAt'> {
    if (!this.config.sessionRenewalEnabled || !text(data.refresh_token, 16384) ||
        /[\u0000-\u0020\u007f]/.test(data.refresh_token) || !integer(data.refresh_expires_in) ||
        typeof data.scope !== 'string' || !data.scope.split(' ').includes('openid') ||
        data.scope.split(' ').includes('offline_access')) return {};
    const refreshExpiresAt = requestedAt + Math.min(data.refresh_expires_in, this.config.sessionSeconds);
    if (refreshExpiresAt <= Math.floor(Date.now() / 1000)) return {};
    return { refreshToken: data.refresh_token, refreshExpiresAt };
  }

  /** The caller durably consumes its local credential before entering this
   * method. No retry is safe after an uncertain token endpoint response. */
  async refresh(refreshToken: string, binding: RefreshBinding): Promise<VerifiedLogin> {
    if (!this.config.sessionRenewalEnabled || !text(refreshToken, 16384) || !text(binding.nonce) ||
        !text(binding.subject, 255) || !text(binding.sid, 255) || !integer(binding.issuedAt) ||
        (binding.authTime !== undefined && !integer(binding.authTime))) throw new ProviderRejected('Session renewal unavailable');
    const discovery = await this.discovery();
    if (discovery.grant_types_supported !== undefined &&
        (!Array.isArray(discovery.grant_types_supported) || !discovery.grant_types_supported.includes('refresh_token'))) {
      throw new ProviderRejected('Session renewal unavailable');
    }
    const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken });
    const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
    if (this.config.clientSecret) {
      headers.authorization = 'Basic ' + Buffer.from(encodeURIComponent(this.config.clientId) + ':' +
        encodeURIComponent(this.config.clientSecret)).toString('base64');
    } else body.set('client_id', this.config.clientId);
    const requestedAt = Math.floor(Date.now() / 1000);
    const result = await this.request(discovery.token_endpoint, { method: 'POST', headers, body });
    if (result.response.status >= 500 || result.response.status === 429) throw new ProviderUnavailable('Session renewal unavailable');
    if (!result.response.ok || !text(result.data.id_token, 16384) || !text(result.data.access_token, 16384) ||
        typeof result.data.token_type !== 'string' || result.data.token_type.toLowerCase() !== 'bearer' ||
        !integer(result.data.expires_in)) throw new ProviderRejected('Session renewal rejected');
    const login = await this.validateSignedTokens(result.data.id_token, result.data.access_token, binding.nonce, binding);
    const credential = this.onlineRefreshCredential(result.data, requestedAt);
    // This bounded profile requires the provider's replacement, never reuse of
    // the old value. Distinct bytes do not prove provider replay enforcement.
    if (!credential.refreshToken || credential.refreshToken === refreshToken) throw new ProviderRejected('Session renewal rejected');
    // The provider issued these tokens no later than now. Rounding the request time down
    // instead cut a token issued in the next second one second short, and its receipt
    // was then refused as outliving the sign-in (staging, 12 December 2026).
    const answeredAt = Math.ceil(Date.now() / 1000);
    const expiresAt = Math.min(login.expiresAt, answeredAt + result.data.expires_in);
    if (expiresAt <= Math.floor(Date.now() / 1000)) throw new ProviderRejected('Session renewal expired');
    return { ...login, ...credential, expiresAt };
  }

  private async validateSignedTokens(idToken: string, accessToken: string, nonce: string, binding?: RefreshBinding): Promise<VerifiedLogin> {
    await this.discovery();
    let id: JWTPayload;
    let access: JWTPayload;
    try {
      id = (await jwtVerify(idToken, this.keys!, {
        issuer: this.config.issuer, audience: this.config.clientId, algorithms: ['RS256'],
        requiredClaims: ['sub', 'iat', 'exp', 'sid', ...(binding ? [] : ['nonce'])], clockTolerance: 5,
      })).payload;
      access = (await jwtVerify(accessToken, this.keys!, {
        issuer: this.config.issuer, audience: 'accesslobby-api', algorithms: ['RS256'],
        requiredClaims: ['sub', 'iat', 'exp', 'sid', 'azp'], clockTolerance: 5,
      })).payload;
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'ERR_JWKS_TIMEOUT' || (e instanceof TypeError)) throw new ProviderUnavailable('Signing keys unavailable');
      throw new ProviderRejected('Invalid signed tokens');
    }
    const now = Math.floor(Date.now() / 1000);
    if (!exactAudience(id.aud, this.config.clientId) || (id.azp !== undefined && id.azp !== this.config.clientId) ||
        (binding ? id.nonce !== undefined && id.nonce !== nonce : id.nonce !== nonce) || !text(id.sub, 255) || !text(id.sid, 255) ||
        !integer(id.iat) || id.iat > now + 5 || !integer(id.exp) || id.exp <= now ||
        access.azp !== this.config.clientId || access.sub !== id.sub || access.sid !== id.sid ||
        !integer(access.iat) || access.iat > now + 5 || !integer(access.exp) || access.exp <= now ||
        (id.email_verified !== undefined && typeof id.email_verified !== 'boolean') ||
        (id.auth_time !== undefined && (!integer(id.auth_time) || id.auth_time > id.iat)) ||
        (binding && (id.sub !== binding.subject || id.sid !== binding.sid || id.iat < binding.issuedAt ||
          // A password entered for another app of the same sign-in moves this time forward, never back. The session keeps its own.
          (id.auth_time !== undefined && (binding.authTime === undefined || id.auth_time < binding.authTime))))) {
      throw new ProviderRejected('Identity claims do not meet the client contract');
    }
    // Everyone sees this name, so an email address is never one. AccessLobby's usernames become
    // email addresses (its PR 399), and a person may type one as their name.
    const displayName = [id.name, id.preferred_username]
      .map(x => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '')
      .find(x => x && !holdsEmail(x))?.slice(0, 160).trim();
    return {
      subject: id.sub, sid: id.sid, issuedAt: id.iat, expiresAt: Math.min(id.exp, access.exp),
      displayName: displayName ?? NO_NAME,
      email: text(id.email, 254) ? id.email : undefined,
      // 14 Dec 2026: an unverified address no longer refuses the sign-in. Changing the
      // email in AccessLobby marks the new one unverified at once, and refusing then
      // locked existing members out. New members still need a verified address (callback).
      emailVerified: id.email_verified === true,
      accessToken, idToken, authTime: id.auth_time as number | undefined,
    };
  }

  /** Why did a session end? Only a plain "suspended" counts; any other answer, or none, is false. */
  async personSuspended(accessToken: string): Promise<boolean> {
    try {
      const { response, data } = await this.request(this.config.apiUrl + '/v1/me', { headers: { accept: 'application/json', authorization: 'Bearer ' + accessToken } });
      return response.status === 403 && rejected('', data).suspended;
    } catch { return false; }
  }

  /** No legacy allowlist or missing-receipt fallback for a new Matlao client. */
  async resolveAndAdmit(login: VerifiedLogin): Promise<PersonAndReceipt> {
    const headers = { accept: 'application/json', authorization: 'Bearer ' + login.accessToken };
    const requestedAt = Date.now();
    const me = await this.request(this.config.apiUrl + '/v1/me', {
      headers: { ...headers, 'x-accesslobby-session-receipt': '1' },
    });
    if (me.response.status === 401 || me.response.status === 403) throw rejected('Identity or client admission denied', me.data);
    if (!me.response.ok) throw new ProviderUnavailable('Identity resolution unavailable');
    const receipt = me.data.peerSession;
    const now = Math.floor(Date.now() / 1000);
    if (me.data.contract !== 'accesslobby.identity.v0.1' || me.data.person?.status !== 'active' ||
        !text(me.data.person?.id, 36) || !uuid.test(me.data.person.id) || receipt?.contract !== 'accesslobby.peer-session.v0.1' ||
        !text(receipt?.receipt, 43) || !/^[A-Za-z0-9_-]{43}$/.test(receipt.receipt) || !integer(receipt?.expiresAt) ||
        receipt.expiresAt <= now || receipt.expiresAt > login.expiresAt || receipt.expiresAt * 1000 > requestedAt + 3600000 ||
        !integer(receipt.checkAfterSeconds) || receipt.checkAfterSeconds > 30 ||
        !integer(receipt.offlineGraceSeconds) || receipt.offlineGraceSeconds < receipt.checkAfterSeconds ||
        receipt.offlineGraceSeconds > 90) throw new ProviderUnavailable('Identity session contract unavailable');
    const admission = await this.request(this.config.apiUrl + '/v1/application-entry', { headers });
    if (admission.response.status === 401 || admission.response.status === 403) throw rejected('Application entry denied', admission.data);
    if (!admission.response.ok) throw new ProviderUnavailable('Application admission unavailable');
    if (admission.data.contract !== 'accesslobby.app-entry.v0.1' || admission.data.clientId !== this.config.clientId ||
        admission.data.admitted !== true || !text(admission.data.applicationId, 36) || !uuid.test(admission.data.applicationId)) {
      throw new ProviderRejected('Invalid application admission');
    }
    if (login.expiresAt <= Math.floor(Date.now() / 1000)) throw new ProviderRejected('Authentication expired');
    return {
      personId: me.data.person.id, receipt: receipt.receipt, expiresAt: receipt.expiresAt,
      checkAfterSeconds: receipt.checkAfterSeconds, offlineGraceSeconds: receipt.offlineGraceSeconds,
    };
  }

  /**
   * AccessLobby's read-only membership projection. It is for choosing a context only; callers
   * recheck it before acting as an organisation and fail closed when it is unavailable.
   * accesslobby.memberships.v0.3 holds the one organisation the person chose to share. An
   * AccessLobby that does not know v0.3 yet refuses it by name; only then is v0.1 asked for.
   */
  async myOrganizations(accessToken: string, personId: string): Promise<SharedOrganizations> {
    const url = this.config.apiUrl + '/v1/my-organizations';
    const headers = { accept: 'application/json', authorization: 'Bearer ' + accessToken };
    let contract = Date.now() < this.choiceUnsupportedUntil ? 'accesslobby.memberships.v0.1' : 'accesslobby.memberships.v0.3';
    let result = await this.request(url, { headers: contract === 'accesslobby.memberships.v0.1' ? headers : { ...headers, 'x-accesslobby-memberships-contract': contract } });
    if (contract === 'accesslobby.memberships.v0.3' && result.response.status === 400 && result.data.error === 'unsupported_memberships_contract') {
      this.choiceUnsupportedUntil = Date.now() + 600000;
      contract = 'accesslobby.memberships.v0.1';
      result = await this.request(url, { headers });
    }
    if (result.response.status === 401 || result.response.status === 403) throw rejected('Organization memberships denied', result.data);
    if (!result.response.ok) throw new ProviderUnavailable('Organization memberships unavailable');
    const data = result.data;
    if (data.contract !== contract || data.person?.id !== personId || !Array.isArray(data.organizations) || data.organizations.length > 200) {
      throw new ProviderUnavailable('Organization membership contract unavailable');
    }
    const chooses = contract === 'accesslobby.memberships.v0.3';
    const choice: OrganizationChoice = chooses ? data.choice?.state : 'all';
    const path = chooses ? data.choice?.path : null;
    if (chooses && (!['not_chosen', 'chosen', 'none', 'ended'].includes(choice) || !text(path, 300) || !/^\/[A-Za-z0-9._~/-]+$/.test(path) || path.startsWith('//') ||
        data.organizations.length !== (choice === 'chosen' ? 1 : 0))) {
      throw new ProviderUnavailable('Organization membership contract unavailable');
    }
    const organizations = data.organizations.map((item: any) => {
      if (!text(item?.id, 36) || !uuid.test(item.id) || !text(item?.name, 200) || !['owner', 'administrator', 'member'].includes(item?.role) ||
          (chooses && !text(item.organizationStatus, 40))) {
        throw new ProviderUnavailable('Organization membership contract unavailable');
      }
      // Any status but active gives no authority.
      return { id: item.id.toLowerCase(), name: item.name.trim().slice(0, 120), role: item.role, suspended: chooses && item.organizationStatus !== 'active' };
    });
    return { choice, choicePath: path, organizations };
  }

  async checkReceipt(receipt: string, maximumExpiry: number): Promise<{ active: boolean; expiresAt: number; checkAfterSeconds: number }> {
    const result = await this.request(this.config.apiUrl + '/v1/peer-sessions/status', {
      method: 'POST', headers: { authorization: 'PeerSession ' + receipt, 'x-accesslobby-client-id': this.config.clientId },
    });
    if (result.response.status === 401 || result.response.status === 403) {
      return { active: false, expiresAt: maximumExpiry, checkAfterSeconds: 30 };
    }
    if (!result.response.ok) throw new ProviderUnavailable('Session validation unavailable');
    if (result.data.contract !== 'accesslobby.peer-session.v0.1' || typeof result.data.active !== 'boolean' ||
        !integer(result.data.expiresAt) || result.data.expiresAt > maximumExpiry ||
        !integer(result.data.checkAfterSeconds) || result.data.checkAfterSeconds > 30) {
      throw new ProviderUnavailable('Invalid session validation');
    }
    return {
      active: result.data.active && result.data.expiresAt > Math.floor(Date.now() / 1000),
      expiresAt: result.data.expiresAt, checkAfterSeconds: result.data.checkAfterSeconds,
    };
  }

  async endBrowserSession(accessToken: string): Promise<void> {
    const { response, data } = await this.request(this.config.apiUrl + '/v1/session/end', {
      method: 'POST', headers: { authorization: 'Bearer ' + accessToken },
    });
    if (response.status === 403) throw rejected('Shared session ending denied', data);
    if (!response.ok || data.contract !== 'accesslobby.browser-session.v0.1' || data.ended !== true) {
      throw new ProviderUnavailable('Shared session ending unavailable');
    }
  }

  async logoutUrl(idToken: string): Promise<string> {
    const discovery = await this.discovery(true);
    if (!discovery.end_session_endpoint) throw new ProviderUnavailable('Issuer logout unavailable');
    const url = new URL(discovery.end_session_endpoint);
    url.searchParams.set('client_id', this.config.clientId);
    url.searchParams.set('id_token_hint', idToken);
    url.searchParams.set('post_logout_redirect_uri', this.config.signedOutUrl);
    return url.toString();
  }
}
