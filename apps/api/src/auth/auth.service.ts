import {
  BadRequestException, ConflictException, ForbiddenException, HttpException,
  Injectable, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { randomUUID, createHmac } from 'node:crypto';
import { DatabaseService } from '../database.js';
import { isInvitePeriod, type InvitePeriod } from './invite-period.js';
import type { SqlClient } from '../database.js';
import { readAuthConfig, AuthConfigurationError, type AuthConfig } from './auth.config.js';
import { loginBudgets } from './login-budget.js';
import {
  accountCsrfToken, cookie, cookieValue, csrfToken, equalSecret, flowCookieName, hash, randomToken,
  safeReturnTo, seal, sessionCookieName, signedOutCookieName, SIGNED_OUT_SECONDS, unseal,
} from './auth.crypto.js';
import {
  AccessLobbyClient, NO_NAME, passwordOnly, ProviderRejected, ProviderUnavailable, type OrganizationMembership, type PersonAndReceipt, type SharedOrganizations, type VerifiedLogin,
} from './accesslobby.client.js';
import { accessLobbyPage } from '../account-links.js';
import { checkedUntil, choiceAllows, DELETION_CHECK_REQUIRED, giveBackCheck, isDeletionCheck, lessCareful, resetDeletionCheck, spendCheck, type DeletionCheck } from './deletion-check.js';
import { holdSuspended, liftSuspension, lockPerson } from './suspension.js';
import { dutiesOf } from './staff-duties.js';
import { deviceName } from './device-name.js';
import { clearSourceCookie, parseSourceCookie, recordSignupSource } from './signup-source.js';
import { ORGANIZATION_TYPES, cleanBusinessCategory, organizationTypeView } from './organization-types.js';
import { extraSeatsView } from '../billing/extra-seats.js';
import { moveProfile, previewMove } from './profile-to-organization.js';
import { SALES, notSoldTo } from '../billing/sales-countries.js';
import { freeSeat, lockTeam, teamSeats } from './team-seats.js';
import { loadCountrySettings, networkCountry, signupRule, type SignupRule } from '../countries/country-settings.js';

export interface AuthRequest {
  headers: Record<string, string | string[] | undefined>;
  method?: string;
  socket?: { remoteAddress?: string };
  originalUrl?: string;
  url?: string;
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
  absolute_expires_at: Date | string | null; refresh_expires_at: Date | string | null;
  refresh_token_ciphertext: string | null; oidc_nonce: string | null; provider_auth_time: string | number | null;
  provider_issued_at: Date | string; credential_generation: number; renewal_attempt_id: string | null;
  renewal_attempted_at: Date | string | null; person_id: string; identity_issuer: string; identity_subject: string;
  last_verified_at: Date | string; check_after_seconds: number; offline_grace_seconds: number;
  kind: string; plan: string; account_country?: string | null; account_display_name: string; user_display_name: string; role: string;
  organization_id: string | null; organization_type: string | null; organization_business_category: string | null; home_account_id: string;
  staff: boolean; two_step_set_at: Date | string | null;
}
interface FlowRow {
  nonce: string; verifier_ciphertext: string; return_to: string; intent: string; issuer: string; client_id: string; invite_code?: string | null; age_confirmed_at?: Date | string | null; created_at: Date | string;
}
/** A staff sign-in whose last password entry is too old is sent through a password check (M-045). */
export class PasswordCheckNeeded extends Error {
  constructor(readonly returnTo: string) { super('A password check is needed'); }
}
/** A quiet return (prompt=none) that AccessLobby could not complete without showing a page (M-051). */
/** A new person tried to join while Matlao is invite-only, without a usable code (M-066). */
export class InviteNeeded extends Error {
  constructor(readonly returnTo = '/') { super('An invite is needed'); }
}
/** M-238: a new person has not said that they are 18 or older. Nothing was created; the invite code is still theirs. */
export class AgeNeeded extends Error {
  constructor(readonly returnTo = '/', readonly invite: string | null = null) { super('An age confirmation is needed'); }
}
/** Why a sign-in was refused, as a fixed Matlao code, with AccessLobby's request ID for support. */
export type SignInRefusal = 'suspended' | 'signup_closed' | 'no_access' | 'session_ended' | 'unverified' | 'refused';
export class SignInRefused extends ForbiddenException {
  constructor(message: string, readonly reason: SignInRefusal, readonly reference?: string) { super(message); }
}
// A code missing here is an unexpected failure, never a decision about the person's access.
const REFUSALS: Record<string, SignInRefusal> = {
  identity_suspended: 'suspended', application_signup_closed: 'signup_closed', application_entry_denied: 'no_access',
  application_unavailable: 'no_access', invalid_peer_session: 'no_access', session_ended: 'session_ended', missing_session: 'session_ended',
};
/** Why a session stopped acting for an organisation the person no longer shares with Matlao. */
function notShared(shared: SharedOrganizations, suspended: boolean): string {
  const back = ' You are back on your own account.';
  if (suspended) return 'This organisation is suspended in AccessLobby, so nobody can act for it now.' + back;
  if (shared.choice === 'not_chosen') return 'Choose in AccessLobby which organisation to share with Matlao.' + back;
  if (shared.choice === 'none') return 'You chose not to share an organisation with Matlao.' + back;
  if (shared.choice === 'chosen') return 'You chose to share a different organisation with Matlao.' + back;
  if (shared.choice === 'ended') return 'The organisation you shared with Matlao is no longer available to you.' + back;
  return 'Matlao can no longer see this organisation in your AccessLobby account.' + back;
}
/** M-129: Admin › Countries does not take new profiles from the visitor's country yet. */
export class CountryClosed extends Error {
  constructor(readonly returnTo = '/') { super('Not open in this country yet'); }
}

/** Invite codes are 10 characters without look-alikes (no I, O, 0 or 1). */
export function inviteCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase().replace(/[\s-]/g, '');
  return /^[A-HJ-NP-Z2-9]{10}$/.test(code) ? code : null;
}

/** How a visit to AccessLobby for two-step sign-in ended; `unknown` when nobody can say. */
export type TwoStepOutcome = 'on' | 'cancelled' | 'other' | 'unknown';
/** The page the person came from, told how it ended. */
export function twoStepReturn(origin: string, returnTo: unknown, outcome: TwoStepOutcome): string {
  const location = new URL(safeReturnTo(returnTo), origin);
  location.searchParams.set('two_step', outcome);
  return location.toString();
}

export class QuietReturnDeclined extends Error {
  constructor(readonly returnTo: string, readonly cookies: string[]) { super('A quiet return was not possible'); }
}
const REAUTH_REQUIRED = { message: 'For your safety, enter your password again to do this.', error: 'reauth_required' };
// When the person last entered their password at AccessLobby. Renewal never changes it.
const passwordAt = (row: { provider_auth_time: string | number | null }): number | null =>
  row.provider_auth_time === null || row.provider_auth_time === undefined ? null : Number(row.provider_auth_time) * 1000;
const time = (value: Date | string): number => new Date(value).getTime();
const effectiveExpiry = (row: SessionRow): number => Math.min(time(row.expires_at), time(row.receipt_expires_at),
  row.absolute_expires_at === null ? Infinity : time(row.absolute_expires_at));
/** Organisation contexts stay off until the operator enables them and AccessLobby allowlists Matlao. */
const organizationsEnabled = () => process.env.MATLAO_ORGANIZATIONS === 'true';
const ORGANIZATION_ROLES: Record<OrganizationMembership['role'], string> = { owner: 'owner', administrator: 'editor', member: 'viewer' };
const organizationChecks = new Map<string, { at: number; role: string }>();
/** Every write goes through here so the cache stays at most 5000 entries, oldest dropped first. */
function rememberOrganizationCheck(key: string, role: string): void {
  organizationChecks.delete(key);
  organizationChecks.set(key, { at: Date.now(), role });
  while (organizationChecks.size > 5000) organizationChecks.delete(organizationChecks.keys().next().value!);
}
// A Matlao-managed account stays reachable only while the identity still holds the
// account_manager role, so revoking the role ends access at the next request (M-022).
const SESSION_SQL = 'SELECT s.*, a.kind, a.plan, a.managed, a.display_name AS account_display_name, ' +
  // An organisation without a country of its own is where the person acting for it lives (M-236).
  'coalesce(a.country,(SELECT h.country FROM accounts h WHERE h.id=i.account_id)) AS account_country, ' +
  'a.accesslobby_organization_id AS organization_id, a.organization_type, a.organization_business_category, i.account_id AS home_account_id, ' +
  'i.display_name AS user_display_name, i.accesslobby_person_id AS person_id, i.issuer AS identity_issuer, ' +
  'i.subject AS identity_subject, i.two_step_set_at, m.role, ' +
  'EXISTS(SELECT 1 FROM staff_roles sr WHERE sr.identity_id=s.identity_id) AS staff FROM auth_sessions s ' +
  'JOIN identities i ON i.id=s.identity_id JOIN accounts a ON a.id=s.active_account_id ' +
  'JOIN account_memberships m ON m.identity_id=s.identity_id AND m.account_id=s.active_account_id ' +
  'WHERE s.token_hash=$1 AND (NOT a.managed OR EXISTS(SELECT 1 FROM staff_roles r WHERE r.identity_id=s.identity_id AND r.role=\'account_manager\'))';

/**
 * How long a started sign-in waits for the person to come back (M-188). Signing in or joining may
 * include opening AccessLobby's confirmation email, whose link works for 30 minutes, after filling
 * in the form. A password check and a quiet return need no email.
 */
const SIGN_IN_WAIT_SECONDS = 45 * 60;
const CHECK_WAIT_SECONDS = 10 * 60;
/** AccessLobby gives whole seconds, and its clock may differ a little from ours. */
const CHECK_CLOCK_SECONDS = 5;
// A person's sign-ins ($1) that still work or could quietly come back; mirrors quietReturnPossible.
const OPEN_SIGN_IN = 'identity_id=$1 AND revoked_at IS NULL AND COALESCE(absolute_expires_at,LEAST(expires_at,receipt_expires_at))>now()';

/** Renewal starts this long before a token runs out. Five minutes, not 90 seconds, so a
 * background tab, whose timers browsers slow to about once a minute, still gets several
 * chances before expiry (staging, 12 December: a hidden tab missed a 90-second window). */
export const RENEWAL_WINDOW_MS = 5 * 60 * 1000;
/** At most half of the current token's life, so short tokens are not renewed on every request.
 * renewal_attempted_at is set when each generation starts (sign-in or the renewal claim). */
function renewalWindow(session: SessionRow): number {
  if (session.renewal_attempted_at === null) return 90000;
  return Math.max(90000, Math.min(RENEWAL_WINDOW_MS, (effectiveExpiry(session) - time(session.renewal_attempted_at)) / 2));
}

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
    if (error instanceof ProviderRejected) throw new SignInRefused('AccessLobby did not admit this sign-in', REFUSALS[error.code ?? ''] ?? 'refused', error.reference);
    if (error instanceof ProviderUnavailable) throw new ServiceUnavailableException('AccessLobby is temporarily unavailable');
    throw error;
  }

  /** M-149: whenever AccessLobby says a person is suspended, their sign-ins end and their public side is hidden. */
  private async noteSuspension(error: unknown, config: AuthConfig, subject: string | undefined): Promise<boolean> {
    if (!(error instanceof ProviderRejected) || !error.suspended || !subject) return false;
    const at = new Date();
    // The refusal stands even if this cannot be stored; their next attempt stores it.
    try { await this.db.transaction(tx => holdSuspended(tx, config.issuer, subject, at)); }
    catch (failure) { process.stderr.write('A suspended person could not be hidden: ' + (failure instanceof Error ? failure.name : 'unknown') + '\n'); }
    return true;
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
  /**
   * The token also names the account a page was opened for, so a page left open while the session
   * moved to another account cannot write as that one. Signing out needs no account.
   */
  private async assertCsrf(req: AuthRequest, token: string, config: AuthConfig, session?: SessionRow): Promise<void> {
    this.assertOrigin(req, config);
    const supplied = req.headers['x-csrf-token'];
    if (typeof supplied !== 'string' || !equalSecret(supplied.split('.')[0]!, csrfToken(token, config.encryptionKey))) {
      throw new ForbiddenException('Reload the page before trying this action');
    }
    if (session && !equalSecret(supplied, await this.pageToken(token, config, session))) {
      throw new ForbiddenException('This page was opened for another account. Reload it before you try again.');
    }
  }
  /** The token for what the session acts as now. It changes for a person only when they hand over their profile (M-241). */
  private async pageToken(token: string, config: AuthConfig, session: SessionRow): Promise<string> {
    const ownIsNew = session.active_account_id === session.home_account_id
      && (await this.db.query("SELECT 1 FROM audit_events WHERE account_id=$1 AND action='account.fresh_start_after_move' LIMIT 1", [session.home_account_id])).rows.length > 0;
    return accountCsrfToken(token, config.encryptionKey, session.active_account_id, session.home_account_id, ownIsNew);
  }

  async start(req: AuthRequest, returnTo: unknown, signup: boolean, reauth: boolean | 'deletion' = false, silent = false, invite?: unknown, adult = false): Promise<{ url: string; setCookie: string }> {
    const { config, client } = this.provider();
    // A quiet return is only for a browser whose own Matlao session just ran out (M-051).
    if (silent && (signup || reauth || !await this.quietReturnPossible(req))) silent = false;
    // Per-client budget plus a global backstop. A forwarding header is used only when the
    // deployment explicitly trusts Cloudflare's CF-Connecting-IP; see login-budget.ts.
    await this.spendSignInBudget(req);
    let url: string;
    const state = randomToken(), nonce = randomToken(), verifier = randomToken(48);
    const intent = signup ? 'signup' : reauth === 'deletion' ? 'deletion' : reauth ? 'reauth' : silent ? 'silent' : 'login';
    const waitSeconds = intent === 'signup' || intent === 'login' ? SIGN_IN_WAIT_SECONDS : CHECK_WAIT_SECONDS;
    const askPassword = !signup && !!cookieValue(req.headers.cookie, signedOutCookieName(config.secureCookies));
    try { url = await client.authorizationUrl(state, nonce, verifier, signup, !!reauth && !signup, askPassword, silent && !askPassword); }
    catch (e) { this.convertProviderError(e); }
    const setCookie = await this.keepFlow({ state, nonce, verifier, returnTo, intent, waitSeconds, invite, adult });
    // Only expired short-lived flow/budget records, never identities or sessions.
    await this.db.query('DELETE FROM auth_oidc_states WHERE expires_at < now()');
    await this.db.query('DELETE FROM auth_login_limits WHERE expires_at < now()');
    // A quiet return still needs the session it comes back from: it says who may return, and to which account.
    const returning = intent === 'silent' ? cookieValue(req.headers.cookie, sessionCookieName(config.secureCookies)) : undefined;
    await this.db.query('DELETE FROM auth_sessions WHERE id IN (' +
      'SELECT id FROM auth_sessions WHERE expires_at < now()-interval \'24 hours\' AND token_hash IS DISTINCT FROM $1 ORDER BY expires_at LIMIT 1000)',
      [returning ? hash(returning) : null]);
    return { url: url!, setCookie };
  }

  /** Remembers a visit to AccessLobby that this browser alone can finish, once. Returns its cookie. */
  private async keepFlow(flow: { state: string; nonce: string; verifier: string; returnTo: unknown; intent: string; waitSeconds: number; invite?: unknown; adult?: boolean }): Promise<string> {
    const { config } = this.provider();
    const binding = randomToken();
    await this.db.query(
      'INSERT INTO auth_oidc_states(state_hash,binding_hash,nonce,verifier_ciphertext,return_to,intent,issuer,client_id,expires_at,invite_code,age_confirmed_at) ' +
      'VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+make_interval(secs => $10),$9,CASE WHEN $11 THEN now() END)',
      [hash(flow.state), hash(binding), flow.nonce, seal(flow.verifier, config.encryptionKey, 'oidc-verifier'),
        safeReturnTo(flow.returnTo), flow.intent, config.issuer, config.clientId,
        inviteCode(flow.invite), flow.waitSeconds, flow.adult === true]);
    return cookie(flowCookieName(flow.state), binding, config.secureCookies, flow.waitSeconds, '/api/auth');
  }

  /**
   * Two-step sign-in is set up at AccessLobby in the same tab (M-225). This is not a sign-in: the person keeps
   * the session, account or organisation they have. Somebody without a session signs in first.
   */
  async startTwoStep(req: AuthRequest, returnTo: unknown): Promise<{ url: string; setCookie: string }> {
    const { client } = this.provider();
    try { await this.localSession(req); }
    catch (error) { if (error instanceof UnauthorizedException) return this.start(req, returnTo, false); throw error; }
    await this.spendSignInBudget(req);
    const state = randomToken(), nonce = randomToken(), verifier = randomToken(48);
    let url: string;
    try { url = await client.authorizationUrl(state, nonce, verifier, false, false, false, false, true); }
    catch (e) { this.convertProviderError(e); }
    // As long as a sign-in: the person may first have to install an app for the codes.
    return { url: url!, setCookie: await this.keepFlow({ state, nonce, verifier, returnTo, intent: 'two_step', waitSeconds: SIGN_IN_WAIT_SECONDS }) };
  }

  /** Whose session this browser holds or held: also one that ran out, or that another tab has just replaced. */
  private async subjectHere(req: AuthRequest, config: AuthConfig): Promise<string | undefined> {
    const token = cookieValue(req.headers.cookie, sessionCookieName(config.secureCookies));
    return token ? (await this.db.query<{ subject: string }>(
      'SELECT subject FROM auth_sessions WHERE token_hash=$1 AND issuer=$2', [hash(token), config.issuer])).rows[0]?.subject : undefined;
  }

  /**
   * Back from the set-up. Nothing here signs anybody in or ends a session, so neither the password rule for staff
   * nor the acting account comes into it. The outcome travels through the browser and AccessLobby's signed claims
   * do not carry it until the next sign-in, so it only ends a suggestion and must never give a right.
   */
  private async finishTwoStep(req: AuthRequest, query: Record<string, unknown>, flow: FlowRow, state: string): Promise<{ location: string; cookies: string[] }> {
    const { config, client } = this.provider();
    const back = (outcome: TwoStepOutcome) => ({ location: twoStepReturn(config.origin, flow.return_to, outcome),
      cookies: [cookie(flowCookieName(state), '', config.secureCookies, 0, '/api/auth')] });
    if (query.iss !== undefined && query.iss !== config.issuer) return back('unknown');
    if (query.kc_action_status === 'cancelled') return back('cancelled');
    if (query.kc_action_status !== 'success' || query.error !== undefined || typeof query.code !== 'string' || !query.code || query.code.length > 4096) return back('unknown');
    let login: VerifiedLogin;
    try { login = await client.exchange(query.code, unseal(flow.verifier_ciphertext, config.encryptionKey, 'oidc-verifier'), flow.nonce); }
    catch (error) { if (error instanceof ProviderRejected || error instanceof ProviderUnavailable) return back('unknown'); throw error; }
    // AccessLobby's page has "Not you?", so somebody else may have finished it: their choice says nothing about this person.
    const here = await this.subjectHere(req, config);
    if (here && here !== login.subject) return back('other');
    const saved = await this.db.query(
      `WITH done AS (UPDATE identities SET two_step_set_at=now() WHERE issuer=$1 AND subject=$2 RETURNING id,account_id)
       INSERT INTO audit_events(actor_id,account_id,action) SELECT id,account_id,'auth.two_step_set_up' FROM done RETURNING actor_id`, [config.issuer, login.subject]);
    return back(saved.rows.length ? 'on' : 'other');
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
    // Before anything that belongs to a sign-in, which this is not.
    if (flow.intent === 'two_step') return this.finishTwoStep(req, query, flow, state);
    // Forget the ended session so the page shows the ordinary sign-in and never tries again.
    const declined = () => new QuietReturnDeclined(safeReturnTo(flow.return_to), [
      cookie(flowCookieName(state), '', config.secureCookies, 0, '/api/auth'),
      cookie(sessionCookieName(config.secureCookies), '', config.secureCookies, 0),
    ]);
    // AccessLobby no longer remembers the person, or needs them to act.
    if (flow.intent === 'silent' && query.error !== undefined) throw declined();
    if ((query.iss !== undefined && query.iss !== config.issuer) || query.error !== undefined ||
        typeof query.code !== 'string' || query.code.length < 1 || query.code.length > 4096) {
      throw new BadRequestException('AccessLobby did not complete this sign-in');
    }
    let login: VerifiedLogin | undefined;
    let person: PersonAndReceipt;
    const startedAt = new Date(Date.now());
    try {
      login = await client.exchange(query.code, unseal(flow.verifier_ciphertext, config.encryptionKey, 'oidc-verifier'), flow.nonce);
      // A quiet return shows nobody a page, so it may only bring back the person who was here (M-225).
      if (flow.intent === 'silent' && await this.subjectHere(req, config) !== login.subject) throw declined();
      person = await client.resolveAndAdmit(login);
    } catch (e) { if (e instanceof QuietReturnDeclined) throw e; await this.noteSuspension(e, config, login?.subject); this.convertProviderError(e); }
    // M-045: a password check must show a password entered just now. Staff powers last
    // only a short time after the last password entry, so an old remembered AccessLobby
    // sign-in is sent through a password check first.
    const enteredAt = login!.authTime === undefined ? null : login!.authTime * 1000;
    const recent = (limitSeconds: number) => enteredAt !== null && enteredAt <= Date.now() + 60000 && Date.now() - enteredAt <= limitSeconds * 1000;
    const forDeletion = flow.intent === 'deletion';
    if ((flow.intent === 'reauth' || forDeletion) && !recent(300)) throw new BadRequestException('The password check did not complete');
    // A check for a deletion is made after it was asked for (M-219): whoever takes the request for a password
    // out of the address gets AccessLobby's remembered sign-in back, with the time of an earlier password.
    if (forDeletion && enteredAt! < time(flow.created_at) - CHECK_CLOCK_SECONDS * 1000) throw new BadRequestException('The password check did not complete');
    const staff = (await this.db.query<{ staff: boolean }>(
      'SELECT EXISTS(SELECT 1 FROM identities i JOIN staff_roles r ON r.identity_id=i.id WHERE i.issuer=$1 AND i.subject=$2) AS staff',
      [config.issuer, login!.subject])).rows[0]?.staff === true;
    if (staff && !recent(config.staffSessionSeconds)) throw new PasswordCheckNeeded(safeReturnTo(flow.return_to));
    const absoluteExpiresAt = new Date(Math.min(startedAt.getTime() + config.sessionSeconds * 1000,
      staff ? enteredAt! + config.staffSessionSeconds * 1000 : Infinity));
    const expiresAt = new Date(Math.min(absoluteExpiresAt.getTime(), login!.expiresAt * 1000, person!.expiresAt * 1000));
    const renewable = config.sessionRenewalEnabled && !!login!.refreshToken &&
      Number.isSafeInteger(login!.refreshExpiresAt) && login!.refreshExpiresAt! * 1000 > Date.now();
    const cookieExpiresAt = renewable ? absoluteExpiresAt : expiresAt;
    // The time the person confirmed it was them, never later than now.
    const checkedAt = new Date(Math.min(enteredAt ?? 0, Date.now()));
    const sessionToken = randomToken();
    const oldToken = cookieValue(req.headers.cookie, sessionCookieName(config.secureCookies));
    let created = false;
    try {
      await this.db.transaction(async tx => {
        // Serialize the first-account path without weakening unique identity constraints.
        await lockPerson(tx, config.issuer, login!.subject);
        const found = await tx.query<{ id: string; account_id: string; accesslobby_person_id: string | null; password_needed_after: Date | string | null }>(
          'SELECT id,account_id,accesslobby_person_id,password_needed_after FROM identities WHERE issuer=$1 AND subject=$2 FOR UPDATE',
          [config.issuer, login!.subject]);
        let identityId: string;
        let accountId: string;
        if (found.rows[0]) {
          const existing = found.rows[0];
          if (existing.accesslobby_person_id !== person!.personId) {
            throw new ConflictException('The identity mapping needs an account review');
          }
          // After a sign-in was ended from another device (M-146), only a browser that is still
          // signed in as this person comes back without a password entered since. AccessLobby
          // gives that time in whole seconds.
          const needed = existing.password_needed_after === null ? null : Math.floor(time(existing.password_needed_after) / 1000) * 1000;
          if (needed !== null && (enteredAt === null || enteredAt < needed) && !(oldToken && (await tx.query(
            `SELECT 1 FROM auth_sessions WHERE ${OPEN_SIGN_IN} AND token_hash=$2`, [existing.id, hash(oldToken)])).rows.length)) {
            throw new PasswordCheckNeeded(safeReturnTo(flow.return_to));
          }
          identityId = existing.id;
          accountId = existing.account_id;
          if (!await liftSuspension(tx, accountId, startedAt)) throw new SignInRefused('AccessLobby did not admit this sign-in', 'suspended');
          // A sign-in without a name keeps the name the person had, unless that is an email address.
          const takesName = login!.displayName === NO_NAME ? "normalize(display_name, NFKC) ~ '[^[:space:]@]@[^[:space:]@]'" : 'true';
          // Keep AccessLobby's name and email current (invoices go to the stored address).
          // Only a confirmed address replaces the stored one, and the row is written only
          // when something changed, so a normal sign-in costs no extra write.
          await tx.query(
            `UPDATE identities SET display_name=CASE WHEN ${takesName} THEN $2 ELSE display_name END, email=CASE WHEN $4 THEN $3 ELSE email END ` +
            `WHERE id=$1 AND ((${takesName} AND display_name IS DISTINCT FROM $2) OR ($4 AND email IS DISTINCT FROM $3))`,
            [identityId, login!.displayName, login!.email ?? null, login!.emailVerified]);
          // The personal Matlao name follows AccessLobby until the member or staff set one (M-109).
          await tx.query(
            `UPDATE accounts SET display_name=$2 WHERE id=$1 AND kind='personal' AND display_name_source='accesslobby' AND display_name IS DISTINCT FROM $2 AND ${takesName}`,
            [accountId, login!.displayName]);
          // M-129: an account from before countries learns its network country once; the
          // member's own choice is never overwritten. No write when nothing is missing.
          const seen = networkCountry(req);
          if (seen) {
            await tx.query(
              "UPDATE accounts SET country=$2, country_source='network' WHERE id=$1 AND kind='personal' AND country IS NULL",
              [accountId, seen]);
          }
          // M-064: once a deletion of this person's own Matlao account has completed, the
          // next sign-in starts a fresh, empty Matlao profile. The "Deleted account" row
          // stays, unlinked, for the records others rely on; AccessLobby is untouched.
          const deleted = await tx.query(
            'SELECT 1 FROM account_deletions WHERE account_id=$1 AND completed_at IS NOT NULL LIMIT 1', [accountId]);
          if (deleted.rows[0]) {
            // A fresh profile is joining again, so the question is asked again (M-238).
            if (!flow.age_confirmed_at) throw new AgeNeeded(safeReturnTo(flow.return_to));
            const fresh = randomUUID();
            await tx.query('INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,\'personal\',$2,\'Free\')', [fresh, login!.displayName]);
            await tx.query('DELETE FROM account_memberships WHERE identity_id=$1 AND account_id=$2', [identityId, accountId]);
            await tx.query('UPDATE identities SET account_id=$2,age_confirmed_at=$3 WHERE id=$1', [identityId, fresh, flow.age_confirmed_at]);
            await tx.query('INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,\'owner\')', [identityId, fresh]);
            await tx.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
              [randomUUID(), identityId, fresh, 'account.fresh_start_after_deletion', fresh, JSON.stringify({ previous: accountId })]);
            await resetDeletionCheck(tx, identityId);
            accountId = fresh;
          }
          // An open page asked for this sign-in and waits for it in another window (/auth-complete/).
          const forOpenPage = forDeletion || safeReturnTo(flow.return_to).startsWith('/auth-complete/');
          if ((forOpenPage || flow.intent === 'silent') && oldToken) {
            // M-219, M-225, M-231: confirming a deletion, signing in for an open page, or coming back quietly after the
            // session ran out, must not move the person out of the organisation or curated account it is in. AccessLobby may
            // end the old sign-in while the new password is typed, so for an open page one that ended in the last hour still
            // says which account that was. Every request checks that they may act for it (authenticate); an account that
            // could not be opened at all is left out here, or the new sign-in could not be used.
            const acting = (await tx.query<{ id: string }>(
              `SELECT s.active_account_id AS id FROM auth_sessions s JOIN account_memberships m ON m.identity_id=s.identity_id AND m.account_id=s.active_account_id
               JOIN accounts a ON a.id=s.active_account_id
               WHERE s.identity_id=$1 AND s.token_hash=$2 AND (s.revoked_at IS NULL OR ($3 AND s.revoked_at>now()-interval '1 hour'))
                 AND (NOT a.managed OR EXISTS(SELECT 1 FROM staff_roles r WHERE r.identity_id=s.identity_id AND r.role='account_manager'))
                 AND (a.kind='personal' OR ($4 AND a.kind='organization' AND a.accesslobby_organization_id IS NOT NULL))`,
              [identityId, hash(oldToken), forOpenPage, organizationsEnabled()])).rows[0];
            if (acting) accountId = acting.id;
          }
        } else {
          // A new Matlao member needs a confirmed email address; existing members do not
          // lose access while a changed address waits for confirmation.
          if (!login!.emailVerified) throw new SignInRefused('Confirm your email address in AccessLobby, then sign in again.', 'unverified');
          // M-066: while Matlao is invite-only, a new person needs an unused invite code.
          // M-129: the visitor's country may have its own rule (open, invite or closed).
          const country = networkCountry(req);
          const countries = await loadCountrySettings(tx);
          const rule = signupRule(countries, (await this.currentSignupSettings(tx)).inviteOnly, country);
          if (rule === 'closed') throw new CountryClosed(safeReturnTo(flow.return_to));
          const inviteOnly = rule === 'invite';
          const invite = inviteOnly ? (await tx.query<{ id: string }>(
            'SELECT id FROM invite_codes WHERE code=$1 AND used_at IS NULL AND revoked_at IS NULL FOR UPDATE', [flow.invite_code ?? ''])).rows[0] : undefined;
          if (inviteOnly && !invite) throw new InviteNeeded(safeReturnTo(flow.return_to));
          // M-238: last, so that somebody who can't join yet is not asked for nothing.
          if (!flow.age_confirmed_at) throw new AgeNeeded(safeReturnTo(flow.return_to), invite ? flow.invite_code! : null);
          identityId = randomUUID();
          accountId = randomUUID();
          // The currency is left empty: it follows the country until the member chooses one.
          await tx.query('INSERT INTO accounts(id,kind,display_name,plan,country,country_source) VALUES($1,\'personal\',$2,\'Free\',$3,$4)',
            [accountId, login!.displayName, country, country ? 'network' : null]);
          await tx.query(
            'INSERT INTO identities(id,issuer,subject,account_id,display_name,email,accesslobby_person_id,age_confirmed_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
            [identityId, config.issuer, login!.subject, accountId, login!.displayName, login!.email ?? null, person!.personId, flow.age_confirmed_at]);
          await tx.query('INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,\'owner\')', [identityId, accountId]);
          if (invite) await tx.query('UPDATE invite_codes SET used_by=$2,used_at=now() WHERE id=$1', [invite.id, identityId]);
          // M-090: remember which invite, member link or campaign brought this new member.
          await recordSignupSource(tx, accountId, invite?.id ?? null, parseSourceCookie(req.headers.cookie));
          created = true;
        }
        if (Date.now() >= expiresAt.getTime() || Date.now() < startedAt.getTime()) throw new UnauthorizedException('Authentication expired before completion');
        const membership = await tx.query<{ role: string }>(
          'SELECT role FROM account_memberships WHERE identity_id=$1 AND account_id=$2', [identityId, accountId]);
        if (!membership.rows[0]) throw new ForbiddenException('Account membership is no longer active');
        if (oldToken) await tx.query('UPDATE auth_sessions SET revoked_at=now(),refresh_token_ciphertext=NULL,renewal_attempt_id=NULL ' +
          'WHERE token_hash=$1 AND revoked_at IS NULL', [hash(oldToken)]);
        await tx.query(
          'INSERT INTO auth_sessions(id,token_hash,identity_id,active_account_id,issuer,client_id,subject,provider_sid,' +
          'provider_issued_at,receipt_ciphertext,access_token_ciphertext,id_token_ciphertext,receipt_expires_at,expires_at,' +
          'last_verified_at,check_after_seconds,offline_grace_seconds,absolute_expires_at,refresh_token_ciphertext,' +
          'refresh_expires_at,oidc_nonce,provider_auth_time,renewal_attempted_at,device,deletion_check_at) ' +
          'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)',
          [randomUUID(), hash(sessionToken), identityId, accountId, config.issuer, config.clientId, login!.subject, login!.sid,
            new Date(login!.issuedAt * 1000), seal(person!.receipt, config.encryptionKey, 'peer-receipt'),
            seal(login!.accessToken, config.encryptionKey, 'access-token'), seal(login!.idToken, config.encryptionKey, 'id-token'),
            new Date(person!.expiresAt * 1000), expiresAt, startedAt, person!.checkAfterSeconds, person!.offlineGraceSeconds,
            renewable ? absoluteExpiresAt : null, renewable ? seal(login!.refreshToken!, config.encryptionKey, 'refresh-token') : null,
            renewable ? new Date(Math.min(login!.refreshExpiresAt! * 1000, absoluteExpiresAt.getTime())) : null,
            renewable ? flow.nonce : null, login!.authTime ?? null, renewable ? startedAt : null,
            deviceName(req.headers['user-agent']), forDeletion ? checkedAt : null]);
        if (forDeletion) await tx.query('UPDATE identities SET deletion_checked_at=$2 WHERE id=$1', [identityId, checkedAt]);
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
        cookie(signedOutCookieName(config.secureCookies), '', config.secureCookies, 0),
        cookie(sessionCookieName(config.secureCookies), sessionToken, config.secureCookies, (cookieExpiresAt.getTime() - Date.now()) / 1000),
        ...(created ? [clearSourceCookie(config.secureCookies)] : []),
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
    const read = async () => (await this.db.query<SessionRow>(SESSION_SQL, [hash(token)])).rows[0];
    let row = await read();
    if (!row) { await this.leaveFreedSeat(token); row = await read(); }
    this.assertCurrentSession(row, config);
    // An organisation context exists only through openOrganization, after a live AccessLobby
    // membership check, and is rechecked in authenticate. Never inferred from a posted ID.
    if (row.kind !== 'personal' && !(row.kind === 'organization' && organizationsEnabled() && row.organization_id)) {
      throw new ForbiddenException('Organization sign-in is not enabled in this release');
    }
    return { session: row, token, config, client };
  }

  /**
   * A session acting for an organisation in which the person no longer has a seat (M-146) goes
   * back to their own account. Pages opened for the organisation cannot write as the person:
   * their request token names the organisation (assertCsrf).
   */
  private async leaveFreedSeat(token: string) {
    await this.db.query(
      `UPDATE auth_sessions s SET active_account_id=i.account_id FROM identities i, accounts o
       WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND i.id=s.identity_id AND o.id=s.active_account_id AND o.kind='organization'
         AND NOT EXISTS (SELECT 1 FROM account_memberships m WHERE m.identity_id=s.identity_id AND m.account_id=s.active_account_id)`, [hash(token)]);
  }

  /** True only when this browser's own session ran out on time: not signed out, not ended
   * by AccessLobby, staff or a failed renewal, and still inside its overall sign-in limit. */
  async quietReturnPossible(req: AuthRequest): Promise<boolean> {
    const { config } = this.provider();
    if (!config.sessionRenewalEnabled || cookieValue(req.headers.cookie, signedOutCookieName(config.secureCookies))) return false;
    const value = cookieValue(req.headers.cookie, sessionCookieName(config.secureCookies));
    if (!value) return false;
    const row = (await this.db.query<SessionRow>(SESSION_SQL, [hash(value)])).rows[0];
    const now = Date.now();
    return !!row && !row.revoked_at && row.issuer === config.issuer && row.client_id === config.clientId &&
      Number.isFinite(effectiveExpiry(row)) && effectiveExpiry(row) <= now &&
      row.absolute_expires_at !== null && time(row.absolute_expires_at) > now;
  }

  private assertCurrentSession(row: SessionRow | undefined, config: AuthConfig): asserts row is SessionRow {
    if (!row || row.revoked_at || row.issuer !== config.issuer || row.client_id !== config.clientId ||
        row.identity_issuer !== row.issuer || row.identity_subject !== row.subject || !row.person_id ||
        !Number.isSafeInteger(row.credential_generation) || row.credential_generation < 0 ||
        !Number.isFinite(effectiveExpiry(row)) || effectiveExpiry(row) <= Date.now()) {
      throw new UnauthorizedException('Your session has ended');
    }
    // A staff role granted during a long member session, or held past the staff limit,
    // ends the session; signing in again asks for the password (M-045).
    const entered = passwordAt(row);
    if (row.staff && (entered === null || Date.now() - entered > config.staffSessionSeconds * 1000)) {
      throw new UnauthorizedException('Sign in again with your password to continue');
    }
  }

  private renewalDue(session: SessionRow, config: AuthConfig, now: number): boolean {
    return config.sessionRenewalEnabled && !!session.refresh_token_ciphertext && !!session.oidc_nonce &&
      session.absolute_expires_at !== null && time(session.absolute_expires_at) > effectiveExpiry(session) &&
      session.refresh_expires_at !== null && time(session.refresh_expires_at) > now &&
      effectiveExpiry(session) - now <= renewalWindow(session) &&
      (session.renewal_attempted_at === null || now - time(session.renewal_attempted_at) >= 30000);
  }

  private async revokeGeneration(session: SessionRow): Promise<boolean> {
    const ended = await this.db.query('UPDATE auth_sessions SET revoked_at=now(),refresh_token_ciphertext=NULL,renewal_attempt_id=NULL ' +
      'WHERE id=$1 AND credential_generation=$2 AND revoked_at IS NULL', [session.id, session.credential_generation]);
    return ended.rowCount === 1;
  }

  /** Called only after a successful, current-generation old receipt check.
   * The one-use claim commits before network work. A crash, malformed reply or
   * lost response never puts its old refresh credential back in the database. */
  private async renew(session: SessionRow, token: string, config: AuthConfig, client: AccessLobbyClient): Promise<boolean> {
    const attemptId = randomUUID();
    const started = Date.now();
    if (!this.renewalDue(session, config, started)) return false;
    const claimed = await this.db.query(
      'UPDATE auth_sessions SET refresh_token_ciphertext=NULL,renewal_attempt_id=$3,renewal_attempted_at=$4 ' +
      'WHERE id=$1 AND credential_generation=$2 AND revoked_at IS NULL AND renewal_attempt_id IS NULL ' +
      'AND refresh_token_ciphertext=$5 AND expires_at>clock_timestamp() AND receipt_expires_at>clock_timestamp() ' +
      'AND absolute_expires_at>clock_timestamp() AND refresh_expires_at>clock_timestamp() RETURNING id',
      [session.id, session.credential_generation, attemptId, new Date(started), session.refresh_token_ciphertext]);
    if (claimed.rowCount !== 1) return false;
    try {
      const login = await client.refresh(unseal(session.refresh_token_ciphertext!, config.encryptionKey, 'refresh-token'), {
        subject: session.subject, sid: session.provider_sid, nonce: session.oidc_nonce!,
        issuedAt: Math.floor(time(session.provider_issued_at) / 1000),
        authTime: session.provider_auth_time === null ? undefined : Number(session.provider_auth_time),
      });
      const person = await client.resolveAndAdmit(login);
      if (person.personId !== session.person_id) throw new ProviderRejected('Identity mapping changed');
      // An erased or expired old receipt is never replaced by a new capability.
      // This second check fences suspension/re-enable and operator session ending
      // that may have occurred during the refresh and new-receipt requests.
      const oldStatus = await client.checkReceipt(unseal(session.receipt_ciphertext, config.encryptionKey, 'peer-receipt'),
        Math.floor(time(session.receipt_expires_at) / 1000));
      if (!oldStatus.active && await client.personSuspended(login.accessToken)) throw new ProviderRejected('Suspended', 'identity_suspended');
      const completed = Date.now();
      const expiresAt = Math.min(time(session.absolute_expires_at!), login.expiresAt * 1000, person.expiresAt * 1000);
      if (!oldStatus.active || oldStatus.expiresAt * 1000 <= completed || effectiveExpiry(session) <= completed ||
          completed < started || expiresAt <= completed || !login.refreshToken || !login.refreshExpiresAt) {
        throw new ProviderRejected('Session renewal could not complete');
      }
      return await this.db.transaction(async tx => {
        const current = (await tx.query<SessionRow>(SESSION_SQL + ' FOR UPDATE OF s', [hash(token)])).rows[0];
        this.assertCurrentSession(current, config);
        if (current.id !== session.id || current.credential_generation !== session.credential_generation ||
            current.renewal_attempt_id !== attemptId || current.person_id !== person.personId ||
            current.subject !== login.subject || current.provider_sid !== login.sid ||
            current.absolute_expires_at === null || time(current.absolute_expires_at) !== time(session.absolute_expires_at!) ||
            (current.kind !== 'personal' && current.kind !== 'organization') || Date.now() < started || Date.now() >= expiresAt ||
            Date.now() >= oldStatus.expiresAt * 1000) throw new ProviderRejected('Session changed during renewal');
        const updated = await tx.query(
          'UPDATE auth_sessions SET receipt_ciphertext=$4,access_token_ciphertext=$5,id_token_ciphertext=$6,' +
          'receipt_expires_at=$7,expires_at=$8,refresh_token_ciphertext=$9,refresh_expires_at=$10,' +
          'last_verified_at=$11,check_after_seconds=$12,offline_grace_seconds=$13,' +
          'credential_generation=credential_generation+1,renewal_attempt_id=NULL ' +
          'WHERE id=$1 AND credential_generation=$2 AND renewal_attempt_id=$3 AND revoked_at IS NULL ' +
          'AND expires_at>clock_timestamp() AND receipt_expires_at>clock_timestamp() AND absolute_expires_at>clock_timestamp()',
          [session.id, session.credential_generation, attemptId, seal(person.receipt, config.encryptionKey, 'peer-receipt'),
            seal(login.accessToken, config.encryptionKey, 'access-token'), seal(login.idToken, config.encryptionKey, 'id-token'),
            new Date(person.expiresAt * 1000), new Date(expiresAt), seal(login.refreshToken!, config.encryptionKey, 'refresh-token'),
            new Date(Math.min(login.refreshExpiresAt! * 1000, time(session.absolute_expires_at!))),
            new Date(started), person.checkAfterSeconds, person.offlineGraceSeconds]);
        if (updated.rowCount !== 1) throw new ProviderRejected('Session changed during renewal');
        return true;
      });
    } catch (error) {
      await this.noteSuspension(error, config, session.subject);
      // A reason for the operator, never a token or provider text: provider errors carry fixed messages.
      process.stderr.write('Session renewal ended a session: ' + (error instanceof ProviderRejected || error instanceof ProviderUnavailable
        ? error.message : error instanceof Error ? error.name : 'unknown') + '\n');
      // Once claimed, even an ambiguous transport failure requires a new code
      // flow. No retry of the consumed credential, cookie write or draft replay.
      await this.db.query('UPDATE auth_sessions SET revoked_at=COALESCE(revoked_at,now()),' +
        'refresh_token_ciphertext=NULL,renewal_attempt_id=NULL WHERE id=$1 AND credential_generation=$2 AND renewal_attempt_id=$3',
      [session.id, session.credential_generation, attemptId]);
      throw new UnauthorizedException('Sign in again to continue');
    }
  }

  private async authenticate(req: AuthRequest, mutation: boolean, requireFresh = false) {
    // A late check must not shorten/revoke a newer receipt. Re-read a bounded
    // number of times when another process installs a new generation.
    let forceFresh = requireFresh;
    for (let pass = 0; pass < 3; pass++) {
      const { session, token, config, client } = await this.localSession(req);
      if (mutation) await this.assertCsrf(req, token, config, session);
      const checkedAt = time(session.last_verified_at);
      const started = Date.now();
      const renew = this.renewalDue(session, config, started);
      let fresh = false;
      let renewed = false;
      if (!Number.isFinite(checkedAt) || started < checkedAt) throw new ServiceUnavailableException('Session verification is temporarily unavailable');
      if (mutation || forceFresh || renew || started - checkedAt >= session.check_after_seconds * 1000) {
        try {
          const status = await client.checkReceipt(
            unseal(session.receipt_ciphertext, config.encryptionKey, 'peer-receipt'),
            Math.floor(time(session.receipt_expires_at) / 1000),
          );
          if (!status.active) {
            if (!await this.revokeGeneration(session)) { forceFresh = true; continue; }
            // An ended session hides nothing by itself, so AccessLobby is asked whether this is a suspension.
            if (await client.personSuspended(unseal(session.access_token_ciphertext, config.encryptionKey, 'access-token'))) {
              await this.noteSuspension(new ProviderRejected('Suspended', 'identity_suspended'), config, session.subject);
            }
            throw new UnauthorizedException('Your AccessLobby session has ended');
          }
          if (Date.now() < started) throw new ProviderUnavailable('Clock changed during validation');
          const checked = await this.db.query(
            'UPDATE auth_sessions SET last_verified_at=GREATEST(last_verified_at,$2),' +
            'receipt_expires_at=LEAST(receipt_expires_at,$3),expires_at=LEAST(expires_at,$3),' +
            'check_after_seconds=LEAST(check_after_seconds,$4) WHERE id=$1 AND credential_generation=$5 AND revoked_at IS NULL',
            [session.id, new Date(started), new Date(status.expiresAt * 1000), status.checkAfterSeconds, session.credential_generation]);
          if (checked.rowCount !== 1) { forceFresh = true; continue; }
          // Retain the shorter returned lifetime for both pre/post-renewal checks.
          session.receipt_expires_at = new Date(Math.min(time(session.receipt_expires_at), status.expiresAt * 1000));
          session.expires_at = new Date(Math.min(time(session.expires_at), status.expiresAt * 1000));
          this.assertCurrentSession(session, config);
          fresh = true;
        } catch (e) {
          if (e instanceof UnauthorizedException) throw e;
          // Read-only grace never renews authority; writes and fresh reads fail closed.
          if (!(e instanceof ProviderUnavailable) || mutation || forceFresh || Date.now() < checkedAt ||
              Date.now() - checkedAt >= session.offline_grace_seconds * 1000) {
            throw new ServiceUnavailableException('Session verification is temporarily unavailable');
          }
        }
      }
      if (renew && fresh) renewed = await this.renew(session, token, config, client);
      // No late response can revive logout or a changed local membership.
      const current = await this.localSession(req);
      if (current.session.id !== session.id) throw new UnauthorizedException('Your session changed');
      // The account may have changed while AccessLobby answered.
      if (mutation) await this.assertCsrf(req, token, config, current.session);
      if (current.session.credential_generation !== session.credential_generation + (renewed ? 1 : 0)) {
        forceFresh = true; continue;
      }
      if (current.session.kind === 'organization') await this.checkOrganization(current.session, current.config, current.client, mutation || forceFresh);
      return current;
    }
    throw new ServiceUnavailableException('Session verification is temporarily unavailable');
  }

  private context(row: SessionRow): AccountContext {
    return { identityId: row.identity_id, accountId: row.active_account_id, plan: row.plan, displayName: row.account_display_name };
  }
  /**
   * Per-client budget plus a global backstop, shared by sign-in starts and the public
   * waitlist (M-066), so neither can be used to flood the other's table.
   */
  async spendSignInBudget(req: AuthRequest, message = 'Too many sign-in attempts. Try again shortly.', purpose: 'login' | 'waitlist' = 'login'): Promise<void> {
    const { config } = this.provider();
    const minute = Math.floor(Date.now() / 60000);
    for (const budget of loginBudgets(req, config.trustCloudflareClientIp, minute, purpose)) {
      const bucket = createHmac('sha256', config.encryptionKey).update(budget.key).digest('hex');
      const limited = await this.db.query<{ hits: number }>(
        'INSERT INTO auth_login_limits(bucket_key,hits,expires_at) VALUES($1,1,now()+interval \'2 minutes\') ' +
        'ON CONFLICT(bucket_key) DO UPDATE SET hits=auth_login_limits.hits+1 RETURNING hits', [bucket]);
      if ((limited.rows[0]?.hits ?? budget.limit + 1) > budget.limit) throw new HttpException(message, 429);
    }
  }

  /**
   * A sign-in that could not finish (expired, reused, started elsewhere) sends the person
   * to the home feed as a guest instead of an error page (owner, 13 December 2026). Clears
   * every leftover sign-in flow cookie and, unless a live Matlao session is present, the
   * session cookie. AccessLobby's own session is not touched.
   */
  async abandonedSignIn(req: AuthRequest): Promise<{ location: string; cookies: string[] }> {
    const secure = (() => { try { return this.provider().config.secureCookies; } catch { return true; } })();
    const header = typeof req.headers.cookie === 'string' ? req.headers.cookie : '';
    const cookies = header.split(';').map((part: string) => part.trim().split('=')[0] ?? '')
      .filter((name: string) => /^matlao_oidc_[A-Za-z0-9_-]{1,16}$/.test(name))
      .map((name: string) => cookie(name, '', secure, 0, '/api/auth'));
    let live = false;
    try { await this.me(req); live = true; } catch { live = false; }
    if (live) return { location: '/', cookies };
    cookies.push(cookie(sessionCookieName(secure), '', secure, 0));
    return { location: '/?signin=expired', cookies };
  }

  /** Invite-only switch (M-066). Signing up is open when sign-in is not configured. */
  signupSettings(): { inviteOnly: boolean; invitesPerMember: number } {
    try { const { config } = this.provider(); return { inviteOnly: config.inviteOnly, invitesPerMember: config.invitesPerMember }; }
    catch { return { inviteOnly: false, invitesPerMember: 0 }; }
  }
  /**
   * The sign-up rules in force (owner, 13 December 2026: an admin page, M-090). Admin › Invites
   * saves commercial_settings key 'invites' { inviteOnly, perMonth }; each value left unset falls
   * back to MATLAO_SIGNUP_MODE / MATLAO_INVITES_PER_MEMBER. With sign-in unconfigured, sign-up is
   * open and nobody gets codes.
   */
  async currentSignupSettings(client: { query: SqlClient['query'] } = this.db): Promise<{ inviteOnly: boolean; invitesPerMember: number; period: InvitePeriod; fromAdmin: { inviteOnly: boolean; perMonth: boolean } }> {
    const env = this.signupSettings();
    const row = (await client.query<{ value: { inviteOnly?: unknown; perMonth?: unknown; period?: unknown } }>("SELECT value FROM commercial_settings WHERE key='invites'")).rows[0]?.value ?? {};
    const adminMode = typeof row.inviteOnly === 'boolean';
    const adminCount = Number.isInteger(row.perMonth) && (row.perMonth as number) >= 0 && (row.perMonth as number) <= 50;
    return {
      inviteOnly: adminMode ? row.inviteOnly as boolean : env.inviteOnly,
      invitesPerMember: adminCount ? row.perMonth as number : env.invitesPerMember,
      // M-106: how often the allowance renews. perMonth keeps its name but counts per period.
      period: isInvitePeriod(row.period) ? row.period : 'month',
      fromAdmin: { inviteOnly: adminMode, perMonth: adminCount },
    };
  }

  /** M-129: whether a new person on this request may create a profile, needs an invite, or may not join yet. */
  async signupRuleFor(req: AuthRequest): Promise<{ rule: SignupRule; country: string | null }> {
    const country = networkCountry(req);
    const [countries, signup] = await Promise.all([loadCountrySettings(this.db), this.currentSignupSettings()]);
    return { rule: signupRule(countries, signup.inviteOnly, country), country };
  }

  async requireAccount(req: AuthRequest): Promise<AccountContext> {
    return this.context((await this.authenticate(req, false)).session);
  }
  /** Sensitive staff source reads require a current provider receipt, without read-only outage grace. */
  async requireFreshAccount(req: AuthRequest): Promise<AccountContext> {
    return this.context((await this.authenticate(req, false, true)).session);
  }
  /**
   * Switches this session into a Matlao-managed account, or back to the person's own
   * account (M-022). Only identities holding the account_manager role can enter a
   * managed account; no password exists for it. Each switch is audited.
   */
  async switchAccount(req: AuthRequest, value: unknown) {
    const { session } = await this.authenticate(req, true);
    const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const own = await this.db.query<{ account_id: string }>('SELECT account_id FROM identities WHERE id=$1', [session.identity_id]);
    const home = own.rows[0]?.account_id;
    const target = body.accountId === 'own' ? home : typeof body.accountId === 'string' ? body.accountId : '';
    if (!target || !/^[0-9a-f-]{36}$/i.test(target)) throw new BadRequestException('Choose an account.');
    return this.db.transaction(async (client) => {
      if (target !== home) {
        const allowed = await client.query<{ kind: string }>(
          `SELECT a.kind FROM accounts a WHERE a.id=$1 AND a.managed AND EXISTS(SELECT 1 FROM staff_roles WHERE identity_id=$2 AND role='account_manager')`, [target, session.identity_id]);
        if (!allowed.rows.length) throw new ForbiddenException('Only Matlao account managers can switch into a managed account.');
        // A sample organisation has no AccessLobby organisation behind it, so no session can act for it (M-231).
        if (allowed.rows[0]!.kind !== 'personal') throw new ForbiddenException('Nobody can switch into an organisation from here. You are still in your own account.');
        await client.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner') ON CONFLICT(identity_id,account_id) DO NOTHING", [session.identity_id, target]);
      }
      await client.query('UPDATE auth_sessions SET active_account_id=$2 WHERE id=$1', [session.id, target]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), session.identity_id, target, target === home ? 'managed.switch_back' : 'managed.switch_in', target, JSON.stringify({ from: session.active_account_id })]);
      return { accountId: target, managed: target !== home };
    });
  }

  /**
   * Live membership check for an organisation context.
   * Writes and fresh reads always ask AccessLobby; other reads reuse a check for up
   * to 30 seconds. Unavailable fails closed. An organisation that ended, is suspended or is
   * no longer shared with Matlao returns the session to the person's own account; a changed role updates the local membership.
   */
  private async checkOrganization(session: SessionRow, config: AuthConfig, client: AccessLobbyClient, live: boolean) {
    const key = session.id + ':' + session.active_account_id;
    const cached = organizationChecks.get(key);
    if (!live && cached && Date.now() - cached.at < 30000 && cached.role === session.role) return;
    let shared: SharedOrganizations;
    try { shared = await client.myOrganizations(unseal(session.access_token_ciphertext, config.encryptionKey, 'access-token'), session.person_id); }
    catch (error) {
      organizationChecks.delete(key);
      if (await this.noteSuspension(error, config, session.subject)) throw new UnauthorizedException('Your AccessLobby session has ended');
      if (error instanceof ProviderRejected) throw new ServiceUnavailableException('AccessLobby did not confirm your organisation membership. Sign in again to act for this organisation.');
      throw new ServiceUnavailableException('Your organisation membership could not be checked. Try again shortly.');
    }
    const listed = shared.organizations.find(item => item.id === session.organization_id);
    const membership = listed?.suspended ? undefined : listed;
    if (!membership) {
      // Not chosen yet, or suspended for now: nothing ended, so the person keeps their team seat.
      const paused = Boolean(listed) || shared.choice === 'not_chosen';
      organizationChecks.delete(key);
      await this.db.transaction(async tx => {
        await tx.query('UPDATE auth_sessions SET active_account_id=$2 WHERE id=$1 AND active_account_id=$3', [session.id, session.home_account_id, session.active_account_id]);
        if (!paused) await tx.query('DELETE FROM account_memberships WHERE identity_id=$1 AND account_id=$2', [session.identity_id, session.active_account_id]);
        await tx.query('DELETE FROM push_subscriptions WHERE identity_id=$1 AND account_id=$2', [session.identity_id, session.active_account_id]);
        await tx.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
          [randomUUID(), session.identity_id, session.active_account_id, paused ? 'organization.membership_paused' : 'organization.membership_ended', session.active_account_id, JSON.stringify({ choice: shared.choice })]);
      });
      throw new ForbiddenException(notShared(shared, Boolean(listed)));
    }
    const role = ORGANIZATION_ROLES[membership.role];
    if (role !== session.role) {
      await this.db.query('UPDATE account_memberships SET role=$3 WHERE identity_id=$1 AND account_id=$2', [session.identity_id, session.active_account_id, role]);
      session.role = role;
    }
    rememberOrganizationCheck(key, role);
  }

  /** The person's AccessLobby organisations, with the Matlao account for each if one exists. */
  async organizations(req: AuthRequest) {
    if (!organizationsEnabled()) return { enabled: false, choice: null, organizations: [] };
    const { session, config, client } = await this.authenticate(req, false, true);
    let shared: SharedOrganizations;
    try { shared = await client.myOrganizations(unseal(session.access_token_ciphertext, config.encryptionKey, 'access-token'), session.person_id); }
    catch (error) { await this.noteSuspension(error, config, session.subject); this.convertProviderError(error); }
    const memberships = shared!.organizations;
    const linked = memberships.length ? await this.db.query<{ id: string; organization_id: string; display_name: string; organization_type: string | null; organization_business_category: string | null }>(
      'SELECT id,accesslobby_organization_id AS organization_id,display_name,organization_type,organization_business_category FROM accounts WHERE accesslobby_organization_id=ANY($1::uuid[])', [memberships.map(item => item.id)]) : { rows: [] };
    // Keep organisation names as AccessLobby has them; written only when one changed.
    const renamed = linked.rows.flatMap(row => {
      const name = memberships.find(item => item.id === row.organization_id)?.name;
      return name && name !== row.display_name ? [{ id: row.id, name }] : [];
    });
    if (renamed.length) {
      const updated = await this.db.query<{ id: string; display_name: string }>(
        'UPDATE accounts AS a SET display_name=r.name FROM unnest($1::uuid[],$2::text[]) AS r(id,name) ' +
        'WHERE a.id=r.id AND a.kind=\'organization\' AND a.display_name_source=\'accesslobby\' RETURNING a.id,a.display_name',
        [renamed.map(item => item.id), renamed.map(item => item.name)]);
      for (const row of linked.rows) row.display_name = updated.rows.find(item => item.id === row.id)?.display_name ?? row.display_name;
    }
    return {
      enabled: true,
      activeAccountId: session.active_account_id,
      // Null while AccessLobby has no such choice: every organisation is listed.
      choice: shared!.choicePath ? { state: shared!.choice, url: accessLobbyPage(shared!.choicePath) } : null,
      organizations: memberships.map(item => {
        const account = linked.rows.find(row => row.organization_id === item.id);
        return { id: item.id, name: item.name, role: item.role, accountId: account?.id ?? null,
          type: account ? organizationTypeView(account.organization_type, account.organization_business_category) : null,
          suspended: item.suspended, canOpen: !item.suspended && (Boolean(account) || item.role !== 'member') };
      }),
    };
  }

  /**
   * Act for an AccessLobby organisation in Matlao. Owners and administrators may open
   * it the first time, which creates its Matlao account; members can join a Matlao
   * account that already exists. The membership is checked live and the switch audited.
   */
  async openOrganization(req: AuthRequest, value: unknown) {
    if (!organizationsEnabled()) throw new ForbiddenException('Organization sign-in is not enabled in this release');
    const { session, config, client } = await this.authenticate(req, true);
    const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const organizationId = typeof body.organizationId === 'string' ? body.organizationId.toLowerCase() : '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(organizationId)) throw new BadRequestException('Choose an organisation.');
    let shared: SharedOrganizations;
    try { shared = await client.myOrganizations(unseal(session.access_token_ciphertext, config.encryptionKey, 'access-token'), session.person_id); }
    catch (error) { await this.noteSuspension(error, config, session.subject); this.convertProviderError(error); }
    const membership = shared!.organizations.find(item => item.id === organizationId);
    if (!membership) throw new ForbiddenException('AccessLobby does not share this organisation with Matlao.');
    if (membership.suspended) throw new ForbiddenException('This organisation is suspended in AccessLobby, so nobody can act for it now.');
    const role = ORGANIZATION_ROLES[membership.role];
    return this.db.transaction(async tx => {
      await lockTeam(tx, organizationId);
      let account = (await tx.query<{ id: string }>('SELECT id FROM accounts WHERE accesslobby_organization_id=$1', [organizationId])).rows[0]?.id;
      if (account) await tx.query("UPDATE accounts SET display_name=$2 WHERE id=$1 AND display_name_source='accesslobby' AND display_name IS DISTINCT FROM $2", [account, membership.name]);
      if (!account) {
        if (membership.role === 'member') throw new ForbiddenException('An owner or administrator of this organisation must open it in Matlao first.');
        account = randomUUID();
        await tx.query("INSERT INTO accounts(id,kind,display_name,plan,accesslobby_organization_id) VALUES($1,'organization',$2,'Free',$3)", [account, membership.name, organizationId]);
        await tx.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
          [randomUUID(), session.identity_id, account, 'organization.account_created', account, JSON.stringify({ organizationId })]);
      }
      // Team seats (M-146): someone new needs a free one. People already in stay when a plan
      // gets smaller, and an owner always gets in. The lock above keeps two from sharing the last.
      const seats = await teamSeats(tx, account);
      if (membership.role !== 'owner' && seats.used >= seats.limit && !seats.people.some(person => person.id === session.identity_id)) {
        throw new ForbiddenException('All of this organisation’s team seats are taken. Ask an owner to free one or to get more seats.');
      }
      await tx.query('INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,$3) ON CONFLICT(identity_id,account_id) DO UPDATE SET role=excluded.role', [session.identity_id, account, role]);
      await tx.query('UPDATE auth_sessions SET active_account_id=$2 WHERE id=$1', [session.id, account]);
      await tx.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), session.identity_id, account, 'organization.switch_in', account, JSON.stringify({ from: session.active_account_id, role: membership.role })]);
      rememberOrganizationCheck(session.id + ':' + account, role);
      return { accountId: account, organizationId, role: membership.role };
    });
  }

  /** The organisation, live from AccessLobby, if this person owns it and acts as themselves now. */
  private async ownedOrganization(session: SessionRow, config: AuthConfig, client: AccessLobbyClient, value: unknown) {
    if (!organizationsEnabled()) throw new ForbiddenException('Organization sign-in is not enabled in this release');
    const id = typeof value === 'string' ? value.toLowerCase() : '';
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw new BadRequestException('Choose an organisation.');
    if (session.active_account_id !== session.home_account_id) throw new BadRequestException('Return to your own account first.');
    let shared: SharedOrganizations;
    try { shared = await client.myOrganizations(unseal(session.access_token_ciphertext, config.encryptionKey, 'access-token'), session.person_id); }
    catch (error) { await this.noteSuspension(error, config, session.subject); this.convertProviderError(error); }
    const found = shared!.organizations.find(item => item.id === id);
    if (!found) throw new ForbiddenException('AccessLobby does not share this organisation with Matlao.');
    if (found.suspended) throw new ForbiddenException('This organisation is suspended in AccessLobby, so nobody can act for it now.');
    if (found.role !== 'owner') throw new ForbiddenException('Only an owner of the organisation can give it a profile.');
    return { id, name: found.name };
  }

  /** What would stay with the page and what would go with the person (M-241). Changes nothing. */
  async previewProfileMove(req: AuthRequest, organizationId: unknown) {
    const { session, config, client } = await this.authenticate(req, false, true);
    const organization = await this.ownedOrganization(session, config, client, organizationId);
    return previewMove(this.db, session.active_account_id, session.identity_id, organization);
  }

  /** The person's profile becomes their organisation's page, after they confirmed it is them (M-241). */
  async moveProfileToOrganization(req: AuthRequest, organizationId: unknown, value: unknown) {
    const personalName = value && typeof value === 'object' ? (value as Record<string, unknown>).personalName : undefined;
    return this.withDeletionCheck(req, async () => {
      const { session, config, client } = await this.localSession(req);
      const organization = await this.ownedOrganization(session, config, client, organizationId);
      const moved = await moveProfile(this.db, { pageId: session.active_account_id, identityId: session.identity_id, sessionId: session.id, organization, personalName });
      rememberOrganizationCheck(session.id + ':' + moved.accountId, 'owner');
      return { accountId: moved.accountId, organizationId: organization.id };
    }, true);
  }

  private async asOrganizationOwner(req: AuthRequest, mutation: boolean): Promise<SessionRow> {
    const { session } = await this.authenticate(req, mutation, true);
    if (session.kind !== 'organization') throw new BadRequestException('Switch to the organisation first.');
    if (session.role !== 'owner') throw new ForbiddenException('Only an owner of the organisation can manage its team seats.');
    return session;
  }

  /** Who holds a team seat, for the organisation's owners (M-146). */
  async organizationSeats(req: AuthRequest) {
    const session = await this.asOrganizationOwner(req, false);
    const seats = await teamSeats(this.db, session.active_account_id);
    return { limit: seats.limit, used: seats.used, people: seats.people.map(person => ({
      id: person.id, name: person.display_name, role: person.role, you: person.id === session.identity_id })),
      extra: await extraSeatsView(this.db, { ...this.context(session), seenIn: networkCountry(req) }) };
  }

  /**
   * Frees someone else's seat. AccessLobby still decides who belongs to the organisation, so
   * the person can take a free seat again until they are removed there. That includes another
   * owner's: roles here are as last seen, and a real owner always gets back in. Their sessions
   * leave at their next request (leaveFreedSeat).
   */
  async freeOrganizationSeat(req: AuthRequest, person: unknown) {
    const session = await this.asOrganizationOwner(req, true);
    if (typeof person !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(person)) throw new BadRequestException('Choose a person.');
    if (person.toLowerCase() === session.identity_id) throw new BadRequestException('You can’t free your own seat.');
    const account = session.active_account_id;
    return this.db.transaction(async tx => {
      await lockTeam(tx, session.organization_id!);
      return { freed: await freeSeat(tx, account, person, session.identity_id) };
    });
  }

  /**
   * The organisation's owner states its kind and business category (M-028). Matlao uses
   * AccessLobby's ten shared kinds and shows both as self-described.
   */
  async setOrganizationType(req: AuthRequest, value: unknown) {
    const { session } = await this.authenticate(req, true);
    if (session.kind !== 'organization') throw new BadRequestException('Switch to the organisation first.');
    if (session.role !== 'owner') throw new ForbiddenException('Only an owner of the organisation can describe it.');
    const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const type = body.type === null || body.type === '' ? null : typeof body.type === 'string' ? body.type : '';
    if (type !== null && !(ORGANIZATION_TYPES as readonly string[]).includes(type)) throw new BadRequestException('Choose a kind of organisation from the list.');
    const category = cleanBusinessCategory(body.businessCategory ?? null);
    if (category === undefined) throw new BadRequestException('Describe what the organisation does in 2 to 80 characters, or leave it empty.');
    if (type === null && category === null) throw new BadRequestException('Choose a kind of organisation or say what it does.');
    await this.db.transaction(async tx => {
      await tx.query('UPDATE accounts SET organization_type=$2,organization_business_category=$3,organization_type_set_at=now() WHERE id=$1', [session.active_account_id, type, category]);
      await tx.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), session.identity_id, session.active_account_id, 'organization.type_set', session.active_account_id, JSON.stringify({ type, businessCategory: category })]);
    });
    return { type: organizationTypeView(type, category) };
  }

  async assertMutation(req: AuthRequest): Promise<AccountContext> {
    const { session } = await this.authenticate(req, true);
    if (!['owner', 'editor'].includes(session.role)) throw new ForbiddenException('This account membership cannot publish changes');
    // Every change made while switched into a managed account is logged with the staff identity.
    if ((session as SessionRow & { managed?: boolean }).managed) {
      await this.db.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), session.identity_id, session.active_account_id, 'managed.request', null, JSON.stringify({ method: req.method, path: String(req.originalUrl ?? req.url ?? '').split('?')[0] })]);
    }
    return this.context(session);
  }

  /** Payout details and staff changes need a recent password entry (M-045). Deletions use withDeletionCheck. */
  async assertRecentPassword(req: AuthRequest): Promise<AccountContext> {
    const actor = await this.assertMutation(req);
    const { session, config } = await this.localSession(req);
    const entered = passwordAt(session);
    if (entered === null || entered > Date.now() + 60000 || Date.now() - entered > config.reauthSeconds * 1000) {
      throw new HttpException(REAUTH_REQUIRED, 403);
    }
    return actor;
  }

  /**
   * Runs a deletion once the person has confirmed it is them, as often as they chose (M-219): every time unless
   * they changed it. `always` is for closing the whole account, which no choice makes easier. Nor does one in a
   * curated account: the choice is the staff member's own, and the content is Matlao's.
   */
  async withDeletionCheck<T>(req: AuthRequest, work: (actor: AccountContext) => Promise<T>, always = false): Promise<T> {
    const actor = await this.assertMutation(req);
    const { session, config } = await this.localSession(req);
    const managed = (session as SessionRow & { managed?: boolean }).managed === true;
    const spent = await spendCheck(this.db, session.id, config.reauthSeconds);
    if (!spent && (always || managed || !await choiceAllows(this.db, session.identity_id))) throw new HttpException(DELETION_CHECK_REQUIRED, 403);
    try { return await work(actor); }
    catch (error) {
      if (spent) await giveBackCheck(this.db, session.id, spent);
      throw error;
    }
  }

  /** How often this person confirms it is them before a deletion, and until when the last check counts. */
  async deletionCheck(req: AuthRequest) {
    const { session } = await this.authenticate(req, false);
    const row = (await this.db.query<{ deletion_check: DeletionCheck; deletion_checked_at: Date | null }>(
      'SELECT deletion_check,deletion_checked_at FROM identities WHERE id=$1', [session.identity_id])).rows[0]!;
    const until = checkedUntil(row.deletion_check, row.deletion_checked_at);
    return { frequency: row.deletion_check, checkedUntil: until && until.getTime() > Date.now() ? until.toISOString() : null };
  }

  /** Asking less often needs a check made for it; asking more often does not. */
  async setDeletionCheck(req: AuthRequest, value: unknown) {
    const { session, config } = await this.authenticate(req, true);
    const frequency = value && typeof value === 'object' ? (value as Record<string, unknown>).frequency : undefined;
    if (!isDeletionCheck(frequency)) throw new BadRequestException('Choose how often from the list.');
    await this.db.transaction(async tx => {
      const from = (await tx.query<{ deletion_check: DeletionCheck }>('SELECT deletion_check FROM identities WHERE id=$1 FOR UPDATE', [session.identity_id])).rows[0]!.deletion_check;
      if (from === frequency) return;
      if (lessCareful(from, frequency) && !await spendCheck(tx, session.id, config.reauthSeconds)) throw new HttpException(DELETION_CHECK_REQUIRED, 403);
      await tx.query('UPDATE identities SET deletion_check=$2 WHERE id=$1', [session.identity_id, frequency]);
      await tx.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), session.identity_id, session.home_account_id, 'auth.deletion_check_set', session.identity_id, JSON.stringify({ from, to: frequency })]);
    });
    return this.deletionCheck(req);
  }

  async me(req: AuthRequest) {
    const { session, token, config } = await this.authenticate(req, false);
    const managed = (session as SessionRow & { managed?: boolean }).managed === true;
    // Set up since they last entered their password, the sign-in's own claim is out of date; a newer password tells the truth again.
    const twoStepSet = session.two_step_set_at !== null && (passwordAt(session) ?? 0) <= time(session.two_step_set_at);
    const twoStepUrl = accessLobbyPage('/two-step');
    const roles = (await this.db.query<{ role: string }>('SELECT role FROM staff_roles WHERE identity_id=$1', [session.identity_id])).rows.map(row => row.role);
    const notSold = await notSoldTo(this.db, { ...this.context(session), seenIn: networkCountry(req) });
    return {
      expiresAt: new Date(effectiveExpiry(session)).toISOString(),
      account: { id: session.active_account_id, displayName: session.account_display_name, kind: session.kind, plan: session.plan, ...(managed ? { managed: true } : {}),
        // Where the member lives, so that forms open on their country (M-236).
        ...(session.account_country ? { country: session.account_country } : {}),
        ...(session.kind === 'organization' ? { role: session.role, organizationType: organizationTypeView(session.organization_type, session.organization_business_category) } : {}) },
      user: { id: session.identity_id, displayName: session.user_display_name },
      csrfToken: await this.pageToken(token, config, session),
      // AccessLobby said a password was all this sign-in used: the page may suggest two-step sign-in.
      ...(twoStepSet ? { twoStepSet } : twoStepUrl && passwordOnly(unseal(session.id_token_ciphertext, config.encryptionKey, 'id-token')) ? { twoStepUrl } : {}),
      capabilities: {
        publishing: ['owner', 'editor'].includes(session.role),
        media: ['B2_ENDPOINT', 'B2_REGION', 'B2_BUCKET', 'B2_ACCESS_KEY_ID', 'B2_SECRET_ACCESS_KEY'].every(key => Boolean(process.env[key])),
        editorialReview: roles.includes('admin') || roles.includes('moderator'),
        platformSettings: roles.includes('admin'),
        accountManagement: roles.includes('account_manager'),
        ...(roles.length ? { staffDuties: dutiesOf(roles) } : {}),
        enquiries: !managed, commerce: false, promotions: false, organizationManagement: session.kind === 'organization' && session.role === 'owner',
        organizations: organizationsEnabled(),
        // M-235: what this person can buy where they are, so pages and menus offer nothing else.
        sales: SALES.filter(sale => !notSold[sale]),
      },
    };
  }

  /**
   * The person's own Matlao sign-ins that still work, on every device (M-146). A sign-in whose
   * short token ran out still counts while a quiet return could bring it back (M-051).
   */
  async signIns(req: AuthRequest) {
    const { session } = await this.authenticate(req, false);
    const rows = (await this.db.query<{ id: string; device: string | null; created_at: Date; last_verified_at: Date }>(
      `SELECT id,device,created_at,last_verified_at FROM auth_sessions WHERE ${OPEN_SIGN_IN}
       ORDER BY (id=$2) DESC,last_verified_at DESC,id LIMIT 50`, [session.identity_id, session.id])).rows;
    return { items: rows.map(row => ({ id: row.id, device: row.device, current: row.id === session.id,
      signedInAt: new Date(row.created_at).toISOString(), lastUsedAt: new Date(row.last_verified_at).toISOString() })) };
  }

  /**
   * Ends one other sign-in, or all of them. This device stays signed in; it has its own sign-out.
   * Ending all of them also stops notifications on every device but this one, because a lost
   * phone would otherwise keep showing them. Which phone belongs to which sign-in is not known,
   * so ending a single one leaves notifications alone. Either way, a browser that is not still
   * signed in needs the password at its next sign-in (see callback).
   */
  async endSignIns(req: AuthRequest, target: unknown, value?: unknown) {
    const { session } = await this.authenticate(req, true);
    const all = target === 'others';
    if (!all && (typeof target !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(target))) throw new BadRequestException('Choose a sign-in to end.');
    if (target === session.id) throw new BadRequestException('Use “Sign out of Matlao” to end the sign-in on this device.');
    const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const keep = typeof body.keepEndpoint === 'string' ? body.keepEndpoint.slice(0, 1000) : '';
    return this.db.transaction(async tx => {
      // The same lock a completing sign-in takes, so none slips in between.
      await tx.query('SELECT 1 FROM identities WHERE id=$1 FOR UPDATE', [session.identity_id]);
      const ended = (await tx.query<{ id: string }>(
        `UPDATE auth_sessions SET revoked_at=now(),refresh_token_ciphertext=NULL,renewal_attempt_id=NULL
         WHERE ${OPEN_SIGN_IN} AND id<>$2 ${all ? '' : 'AND id=$3'} RETURNING id`, all ? [session.identity_id, session.id] : [session.identity_id, session.id, target])).rows.length;
      if (ended || all) {
        await tx.query('UPDATE identities SET password_needed_after=clock_timestamp() WHERE id=$1', [session.identity_id]);
        // M-219: a lost or unknown device is a reason to ask before every deletion again.
        await resetDeletionCheck(tx, session.identity_id);
      }
      if (all) await tx.query('DELETE FROM push_subscriptions WHERE (account_id=$1 OR identity_id=$2) AND endpoint<>$3', [session.home_account_id, session.identity_id, keep]);
      if (ended) await tx.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), session.identity_id, session.home_account_id, 'auth.sign_ins_ended', all ? null : target, JSON.stringify({ ended })]);
      return { ended };
    });
  }

  async logout(req: AuthRequest, scope: unknown): Promise<{ setCookie: string[]; result: { signedOut: true; sharedSignOut: string; redirectTo?: string } }> {
    if (scope !== undefined && scope !== 'this_app' && scope !== 'all_connected_apps') throw new BadRequestException('Invalid sign-out scope');
    const { config, client } = this.provider();
    const token = this.token(req, config);
    await this.assertCsrf(req, token, config);
    // Local sign-out works during an identity-provider outage and also clears expired local sessions.
    const ended = await this.db.query<SessionRow>(
      'UPDATE auth_sessions SET revoked_at=COALESCE(revoked_at,now()),refresh_token_ciphertext=NULL,renewal_attempt_id=NULL ' +
      'WHERE token_hash=$1 RETURNING *', [hash(token)]);
    const result: { signedOut: true; sharedSignOut: string; redirectTo?: string } = { signedOut: true, sharedSignOut: 'not_requested' };
    if (scope === 'all_connected_apps') {
      result.sharedSignOut = 'unavailable';
      const row = ended.rows[0];
      if (row && row.issuer === config.issuer && row.client_id === config.clientId) {
        try {
          await client.endBrowserSession(unseal(row.access_token_ciphertext, config.encryptionKey, 'access-token'));
          result.redirectTo = await client.logoutUrl(unseal(row.id_token_ciphertext, config.encryptionKey, 'id-token'));
          result.sharedSignOut = 'issuer_confirmation_required';
        } catch (error) {
          // Local logout succeeded; do not claim issuer/all-app completion.
          await this.noteSuspension(error, config, row.subject);
        }
      }
    }
    return {
      setCookie: [
        cookie(sessionCookieName(config.secureCookies), '', config.secureCookies, 0),
        cookie(signedOutCookieName(config.secureCookies), randomToken(), config.secureCookies, SIGNED_OUT_SECONDS),
      ],
      result,
    };
  }
}
