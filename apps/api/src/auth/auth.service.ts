import {
  BadRequestException, ConflictException, ForbiddenException, HttpException,
  Injectable, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { randomUUID, createHmac } from 'node:crypto';
import { DatabaseService } from '../database.js';
import { readAuthConfig, AuthConfigurationError, type AuthConfig } from './auth.config.js';
import {
  cookie, cookieValue, csrfToken, equalSecret, flowCookieName, hash, randomToken,
  safeReturnTo, seal, sessionCookieName, unseal,
} from './auth.crypto.js';
import {
  AccessLobbyClient, ProviderRejected, ProviderUnavailable, type PersonAndReceipt, type VerifiedLogin,
} from './accesslobby.client.js';

export interface AuthRequest {
  headers: Record<string, string | string[] | undefined>;
  method?: string;
  socket?: { remoteAddress?: string };
}
export interface AccountContext {
  identityId: string;
  accountId: string;
  plan: string;
  displayName: string;
}
interface SessionRow {
  id: string; token_hash: string; identity_id: string; active_account_id: string;
  issuer: string; client_id: string; subject: string; provider_sid: string;
  receipt_ciphertext: string; access_token_ciphertext: string; id_token_ciphertext: string;
  receipt_expires_at: Date | string; expires_at: Date | string; revoked_at: Date | string | null;
  last_verified_at: Date | string; check_after_seconds: number; offline_grace_seconds: number;
  kind: string; plan: string; account_display_name: string; user_display_name: string; role: string;
}
interface FlowRow {
  nonce: string; verifier_ciphertext: string; return_to: string; issuer: string; client_id: string;
}
const time = (value: Date | string): number => new Date(value).getTime();
const SESSION_SQL = 'SELECT s.*, a.kind, a.plan, a.display_name AS account_display_name, ' +
  'i.display_name AS user_display_name, m.role FROM auth_sessions s ' +
  'JOIN identities i ON i.id=s.identity_id JOIN accounts a ON a.id=s.active_account_id ' +
  'JOIN account_memberships m ON m.identity_id=s.identity_id AND m.account_id=s.active_account_id ' +
  'WHERE s.token_hash=$1';

@Injectable()
export class AuthService {
  private runtime?: { config: AuthConfig; client: AccessLobbyClient };
  constructor(private readonly db: DatabaseService) {}

  private provider(): { config: AuthConfig; client: AccessLobbyClient } {
    if (this.runtime) return this.runtime;
    try {
      const config = readAuthConfig();
      this.runtime = { config, client: new AccessLobbyClient(config) };
      return this.runtime;
    } catch (e) {
      if (e instanceof AuthConfigurationError) throw new ServiceUnavailableException('Sign-in is not configured for this environment');
      throw e;
    }
  }

  private convertProviderError(error: unknown): never {
    if (error instanceof ProviderRejected) throw new ForbiddenException('AccessLobby did not admit this sign-in');
    if (error instanceof ProviderUnavailable) throw new ServiceUnavailableException('AccessLobby is temporarily unavailable');
    throw error;
  }

  private token(req: AuthRequest, config: AuthConfig): string {
    const value = cookieValue(req.headers.cookie, sessionCookieName(config.secureCookies));
    if (!value) throw new UnauthorizedException('Sign in to continue');
    return value;
  }

  private assertOrigin(req: AuthRequest, config: AuthConfig): void {
    if (req.headers.origin !== config.origin) throw new ForbiddenException('This request must originate from Matlao');
    if (req.headers['sec-fetch-site'] === 'cross-site') throw new ForbiddenException('Cross-site action refused');
  }
  private assertCsrf(req: AuthRequest, token: string, config: AuthConfig): void {
    this.assertOrigin(req, config);
    const supplied = req.headers['x-csrf-token'];
    if (typeof supplied !== 'string' || !equalSecret(supplied, csrfToken(token, config.encryptionKey))) {
      throw new ForbiddenException('Reload the page before trying this action');
    }
  }

  async start(req: AuthRequest, returnTo: unknown, signup: boolean): Promise<{ url: string; setCookie: string }> {
    const { config, client } = this.provider();
    // Use the actual socket, never an unverified forwarding header, for this additional bounded budget.
    const minute = Math.floor(Date.now() / 60000);
    const bucket = createHmac('sha256', config.encryptionKey)
      .update('login:' + (req.socket?.remoteAddress ?? 'unknown') + ':' + minute).digest('hex');
    const limited = await this.db.query<{ hits: number }>(
      'INSERT INTO auth_login_limits(bucket_key,hits,expires_at) VALUES($1,1,now()+interval \'2 minutes\') ' +
      'ON CONFLICT(bucket_key) DO UPDATE SET hits=auth_login_limits.hits+1 RETURNING hits', [bucket]);
    if ((limited.rows[0]?.hits ?? 101) > 100) throw new HttpException('Too many sign-in attempts. Try again shortly.', 429);
    const state = randomToken();
    const binding = randomToken();
    const nonce = randomToken();
    const verifier = randomToken(48);
    let url: string;
    try { url = await client.authorizationUrl(state, nonce, verifier, signup); }
    catch (e) { this.convertProviderError(e); }
    await this.db.query(
      'INSERT INTO auth_oidc_states(state_hash,binding_hash,nonce,verifier_ciphertext,return_to,intent,issuer,client_id,expires_at) ' +
      'VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+interval \'10 minutes\')',
      [hash(state), hash(binding), nonce, seal(verifier, config.encryptionKey, 'oidc-verifier'),
        safeReturnTo(returnTo), signup ? 'signup' : 'login', config.issuer, config.clientId]);
    // Only expired short-lived flow/budget records, never identities or sessions.
    await this.db.query('DELETE FROM auth_oidc_states WHERE expires_at < now()');
    await this.db.query('DELETE FROM auth_login_limits WHERE expires_at < now()');
    await this.db.query('DELETE FROM auth_sessions WHERE id IN (' +
      'SELECT id FROM auth_sessions WHERE expires_at < now()-interval \'24 hours\' ORDER BY expires_at LIMIT 1000)');
    return { url: url!, setCookie: cookie(flowCookieName(state), binding, config.secureCookies, 600, '/api/auth') };
  }

  async callback(req: AuthRequest, query: Record<string, unknown>): Promise<{ location: string; cookies: string[] }> {
    const { config, client } = this.provider();
    const state = query.state;
    if (typeof state !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(state)) throw new BadRequestException('Invalid sign-in response');
    const binding = cookieValue(req.headers.cookie, flowCookieName(state));
    if (!binding) throw new BadRequestException('This sign-in was started in another browser or has expired');
    const consumed = await this.db.query<FlowRow>(
      'DELETE FROM auth_oidc_states WHERE state_hash=$1 AND binding_hash=$2 AND expires_at>now() RETURNING *',
      [hash(state), hash(binding)]);
    const flow = consumed.rows[0];
    if (!flow || flow.issuer !== config.issuer || flow.client_id !== config.clientId) {
      throw new BadRequestException('This sign-in has expired or was already used');
    }
    if ((query.iss !== undefined && query.iss !== config.issuer) || query.error !== undefined ||
        typeof query.code !== 'string' || query.code.length < 1 || query.code.length > 4096) {
      throw new BadRequestException('AccessLobby did not complete this sign-in');
    }
    let login: VerifiedLogin;
    let person: PersonAndReceipt;
    const startedAt = new Date();
    try {
      login = await client.exchange(query.code, unseal(flow.verifier_ciphertext, config.encryptionKey, 'oidc-verifier'), flow.nonce);
      person = await client.resolveAndAdmit(login);
    } catch (e) { this.convertProviderError(e); }
    const expiresAt = new Date(Math.min(
      startedAt.getTime() + config.sessionSeconds * 1000, login!.expiresAt * 1000, person!.expiresAt * 1000,
    ));
    const sessionToken = randomToken();
    const oldToken = cookieValue(req.headers.cookie, sessionCookieName(config.secureCookies));
    try {
      await this.db.transaction(async tx => {
        // Serialize the first-account path without weakening unique identity constraints.
        await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [config.issuer + '\n' + login!.subject]);
        const found = await tx.query<{ id: string; account_id: string; accesslobby_person_id: string | null }>(
          'SELECT id,account_id,accesslobby_person_id FROM identities WHERE issuer=$1 AND subject=$2 FOR UPDATE',
          [config.issuer, login!.subject]);
        let identityId: string;
        let accountId: string;
        if (found.rows[0]) {
          const existing = found.rows[0];
          if (existing.accesslobby_person_id !== person!.personId) {
            throw new ConflictException('The identity mapping needs an account review');
          }
          identityId = existing.id;
          accountId = existing.account_id;
        } else {
          identityId = randomUUID();
          accountId = randomUUID();
          await tx.query('INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,\'personal\',$2,\'Free\')', [accountId, login!.displayName]);
          await tx.query(
            'INSERT INTO identities(id,issuer,subject,account_id,display_name,email,accesslobby_person_id) VALUES($1,$2,$3,$4,$5,$6,$7)',
            [identityId, config.issuer, login!.subject, accountId, login!.displayName, login!.email ?? null, person!.personId]);
          await tx.query('INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,\'owner\')', [identityId, accountId]);
        }
        if (Date.now() >= expiresAt.getTime() || Date.now() < startedAt.getTime()) throw new UnauthorizedException('Authentication expired before completion');
        const membership = await tx.query<{ role: string }>(
          'SELECT role FROM account_memberships WHERE identity_id=$1 AND account_id=$2', [identityId, accountId]);
        if (!membership.rows[0]) throw new ForbiddenException('Account membership is no longer active');
        if (oldToken) await tx.query('UPDATE auth_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL', [hash(oldToken)]);
        await tx.query(
          'INSERT INTO auth_sessions(id,token_hash,identity_id,active_account_id,issuer,client_id,subject,provider_sid,' +
          'provider_issued_at,receipt_ciphertext,access_token_ciphertext,id_token_ciphertext,receipt_expires_at,expires_at,' +
          'last_verified_at,check_after_seconds,offline_grace_seconds) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
          [randomUUID(), hash(sessionToken), identityId, accountId, config.issuer, config.clientId, login!.subject, login!.sid,
            new Date(login!.issuedAt * 1000), seal(person!.receipt, config.encryptionKey, 'peer-receipt'),
            seal(login!.accessToken, config.encryptionKey, 'access-token'), seal(login!.idToken, config.encryptionKey, 'id-token'),
            new Date(person!.expiresAt * 1000), expiresAt, startedAt, person!.checkAfterSeconds, person!.offlineGraceSeconds]);
        await tx.query('INSERT INTO audit_events(actor_id,account_id,action) VALUES($1,$2,\'auth.signed_in\')', [identityId, accountId]);
      });
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new ConflictException('This identity is already associated with an account');
      throw e;
    }
    return {
      location: new URL(safeReturnTo(flow.return_to), config.origin).toString(),
      cookies: [
        cookie(flowCookieName(state), '', config.secureCookies, 0, '/api/auth'),
        cookie(sessionCookieName(config.secureCookies), sessionToken, config.secureCookies, (expiresAt.getTime() - Date.now()) / 1000),
      ],
    };
  }

  private async localSession(req: AuthRequest): Promise<{ session: SessionRow; token: string; config: AuthConfig; client: AccessLobbyClient }> {
    // Anonymous /me remains 401 even when deployment credentials are not configured yet.
    if (!cookieValue(req.headers.cookie, '__Host-matlao_session') && !cookieValue(req.headers.cookie, 'matlao_session')) {
      throw new UnauthorizedException('Sign in to continue');
    }
    const { config, client } = this.provider();
    const token = this.token(req, config);
    const row = (await this.db.query<SessionRow>(SESSION_SQL, [hash(token)])).rows[0];
    if (!row || row.revoked_at || row.issuer !== config.issuer || row.client_id !== config.clientId ||
        !Number.isFinite(time(row.expires_at)) || !Number.isFinite(time(row.receipt_expires_at)) ||
        time(row.expires_at) <= Date.now() || time(row.receipt_expires_at) <= Date.now()) throw new UnauthorizedException('Your session has ended');
    // Organization activation requires a separate live membership selection contract. Never infer it from a posted ID.
    if (row.kind !== 'personal') throw new ForbiddenException('Organization sign-in is not enabled in this release');
    return { session: row, token, config, client };
  }

  private async authenticate(req: AuthRequest, mutation: boolean, requireFresh = false) {
    const authenticated = await this.localSession(req);
    const { session, token, config, client } = authenticated;
    if (mutation) this.assertCsrf(req, token, config);
    const checkedAt = time(session.last_verified_at);
    const started = Date.now();
    if (!Number.isFinite(checkedAt) || started < checkedAt) throw new ServiceUnavailableException('Session verification is temporarily unavailable');
    if (mutation || requireFresh || started - checkedAt >= session.check_after_seconds * 1000) {
      try {
        const status = await client.checkReceipt(
          unseal(session.receipt_ciphertext, config.encryptionKey, 'peer-receipt'),
          Math.floor(time(session.receipt_expires_at) / 1000),
        );
        if (!status.active) {
          await this.db.query('UPDATE auth_sessions SET revoked_at=now() WHERE id=$1 AND revoked_at IS NULL', [session.id]);
          throw new UnauthorizedException('Your AccessLobby session has ended');
        }
        if (Date.now() < started) throw new ProviderUnavailable('Clock changed during validation');
        await this.db.query(
          'UPDATE auth_sessions SET last_verified_at=GREATEST(last_verified_at,$2),' +
          'receipt_expires_at=LEAST(receipt_expires_at,$3),expires_at=LEAST(expires_at,$3),' +
          'check_after_seconds=LEAST(check_after_seconds,$4) WHERE id=$1 AND revoked_at IS NULL',
          [session.id, new Date(started), new Date(status.expiresAt * 1000), status.checkAfterSeconds]);
      } catch (e) {
        if (e instanceof UnauthorizedException) throw e;
        // Read-only grace is bounded by the last *successful* request start; writes fail closed.
        if (!(e instanceof ProviderUnavailable) || mutation || requireFresh || Date.now() < checkedAt ||
            Date.now() - checkedAt >= session.offline_grace_seconds * 1000) {
          throw new ServiceUnavailableException('Session verification is temporarily unavailable');
        }
      }
    }
    // Re-read after network waits: an old response cannot revive or authorize a revoked local session.
    const current = await this.localSession(req);
    if (current.session.id !== session.id) throw new UnauthorizedException('Your session changed');
    return current;
  }

  private context(row: SessionRow): AccountContext {
    return { identityId: row.identity_id, accountId: row.active_account_id, plan: row.plan, displayName: row.account_display_name };
  }
  async requireAccount(req: AuthRequest): Promise<AccountContext> {
    return this.context((await this.authenticate(req, false)).session);
  }
  /** Sensitive staff source reads require a current provider receipt, without read-only outage grace. */
  async requireFreshAccount(req: AuthRequest): Promise<AccountContext> {
    return this.context((await this.authenticate(req, false, true)).session);
  }
  async assertMutation(req: AuthRequest): Promise<AccountContext> {
    const { session } = await this.authenticate(req, true);
    if (!['owner', 'editor'].includes(session.role)) throw new ForbiddenException('This account membership cannot publish changes');
    return this.context(session);
  }

  async me(req: AuthRequest) {
    const { session, token, config } = await this.authenticate(req, false);
    const editorial = await this.db.query<{ allowed: boolean }>(
      "SELECT EXISTS(SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role IN('admin','moderator')) AS allowed",
      [session.identity_id],
    );
    return {
      account: { id: session.active_account_id, displayName: session.account_display_name, kind: session.kind, plan: session.plan },
      user: { id: session.identity_id, displayName: session.user_display_name },
      csrfToken: csrfToken(token, config.encryptionKey),
      capabilities: {
        publishing: ['owner', 'editor'].includes(session.role),
        media: ['B2_ENDPOINT', 'B2_REGION', 'B2_BUCKET', 'B2_ACCESS_KEY_ID', 'B2_SECRET_ACCESS_KEY'].every(key => Boolean(process.env[key])),
        editorialReview: editorial.rows[0]?.allowed === true,
        enquiries: true, commerce: false, promotions: false, organizationManagement: false,
      },
    };
  }

  async logout(req: AuthRequest, scope: unknown): Promise<{ setCookie: string; result: { signedOut: true; sharedSignOut: string; redirectTo?: string } }> {
    if (scope !== undefined && scope !== 'this_app' && scope !== 'all_connected_apps') throw new BadRequestException('Invalid sign-out scope');
    const { config, client } = this.provider();
    const token = this.token(req, config);
    this.assertCsrf(req, token, config);
    // Local sign-out works during an identity-provider outage and also clears expired local sessions.
    const ended = await this.db.query<SessionRow>(
      'UPDATE auth_sessions SET revoked_at=COALESCE(revoked_at,now()) WHERE token_hash=$1 RETURNING *', [hash(token)]);
    const result: { signedOut: true; sharedSignOut: string; redirectTo?: string } = { signedOut: true, sharedSignOut: 'not_requested' };
    if (scope === 'all_connected_apps') {
      result.sharedSignOut = 'unavailable';
      const row = ended.rows[0];
      if (row && row.issuer === config.issuer && row.client_id === config.clientId) {
        try {
          await client.endBrowserSession(unseal(row.access_token_ciphertext, config.encryptionKey, 'access-token'));
          result.redirectTo = await client.logoutUrl(unseal(row.id_token_ciphertext, config.encryptionKey, 'id-token'));
          result.sharedSignOut = 'issuer_confirmation_required';
        } catch { /* Local logout succeeded; do not claim issuer/all-app completion. */ }
      }
    }
    return { setCookie: cookie(sessionCookieName(config.secureCookies), '', config.secureCookies, 0), result };
  }
}
