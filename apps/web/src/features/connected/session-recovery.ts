import type { Session } from "./contracts";

export type SessionStatus = "loading" | "authenticated" | "guest" | "expired" | "error";
export type SessionState = { status: SessionStatus; session: Session | null; error: string; checking: boolean };
export const initialSessionState: SessionState = { status: "loading", session: null, error: "", checking: false };

/** A shared account alone is not permission to recover another person's private work. */
export function sameSessionOwner(left: Session | null, right: Session | null): boolean {
  return Boolean(left && right && left.user.id === right.user.id && left.account.id === right.account.id);
}

export function sessionOwnerKey(session: Session): string {
  return JSON.stringify([session.user.id, session.account.id]);
}

export function accountRecoveryView(retained: Session | null, current: SessionState) {
  const confirmed = current.status === "authenticated" ? current.session : null;
  const differentAccount = Boolean(retained && confirmed && !sameSessionOwner(retained, confirmed));
  const visible = Boolean(confirmed && !differentAccount);
  return { confirmed, differentAccount, visible, snapshot: visible ? confirmed : retained };
}

export function sessionExpiry(session: (Session & { expiresAt?: string }) | null): number | null {
  if (session?.expiresAt === undefined) return null; // Older servers can still be checked through /auth/me.
  const expires = Date.parse(session.expiresAt);
  return Number.isFinite(expires) ? expires : 0;
}

/** Matches the server's renewal window (RENEWAL_WINDOW_MS in the API). */
export const RENEWAL_WINDOW_MS = 5 * 60 * 1000;
/** A hidden tab checks in only when its session is close enough to expiry for the server to renew it. */
export function renewalSoon(session: (Session & { expiresAt?: string }) | null, now: number): boolean {
  return renewalSoonAt(sessionExpiry(session), now);
}
function renewalSoonAt(expires: number | null, now: number): boolean {
  return expires !== null && expires > now && expires - now <= RENEWAL_WINDOW_MS;
}

/** The expiry a tick should plan around: the confirmed session's, or, while a check has failed
 *  (status `error`, session null), the last one the server confirmed. */
export function plannedExpiry(current: Pick<SessionState, "status" | "session">, lastKnownExpiry: number | null): number | null {
  if (current.session) return sessionExpiry(current.session);
  return current.status === "error" ? lastKnownExpiry : null;
}

/** A local timer looks this often; only a tick that is due reaches the network. */
export const SESSION_TICK_MS = 30 * 1000;
/** A visible tab asks /api/auth/me at least this often when nothing else has. Focus, return to
 *  the tab, reconnecting and every API request check sooner, and the server rechecks AccessLobby
 *  on any request once check_after_seconds (at most 30 s) has passed, so this only sets how soon
 *  an idle screen learns of a sign-out made elsewhere. */
export const VISIBLE_CHECK_MS = 5 * 60 * 1000;
/** Whether a timer tick should ask the server. Inside the renewal window every tick asks, hidden
 *  or not (about ten chances in five minutes, enough for the server's 90-second minimum window
 *  even with browsers slowing hidden timers to once a minute). With no confirmed session (still
 *  loading, or the last check failed) a visible tab asks on every tick, so one failed
 *  /api/auth/me on mobile data does not leave the session to lapse; after a failure the last
 *  confirmed expiry still counts for the renewal window. Otherwise only a visible tab asks, and
 *  only every VISIBLE_CHECK_MS. */
export function sessionTickDue(
  current: Pick<SessionState, "status" | "session">, hidden: boolean, lastCheck: number, now: number, lastKnownExpiry: number | null = null,
): boolean {
  if (!hidden && (current.status === "error" || current.status === "loading")) return true;
  if (renewalSoonAt(plannedExpiry(current, lastKnownExpiry), now)) return true;
  return !hidden && now - lastCheck >= VISIBLE_CHECK_MS;
}

/** Whether focus, a return to the tab, pageshow or reconnecting should ask the server. */
export function sessionWakeDue(current: Pick<SessionState, "status" | "session">, hidden: boolean, now: number, lastKnownExpiry: number | null = null): boolean {
  return !hidden || renewalSoonAt(plannedExpiry(current, lastKnownExpiry), now);
}

let requestEpoch = 0;
let workEpoch = 0;
/** Responses from older authority may be ignored without cancelling same-account work. */
export const sessionRequestEpoch = (): number => requestEpoch;
/** Identity, CSRF or verification loss invalidates actions as well as old responses. */
export const sessionWorkEpoch = (): number => workEpoch;
export const advanceSessionRequestEpoch = (): number => { workEpoch++; return ++requestEpoch; };

export const reauthenticationMessageType = "matlao:reauthentication-complete";
export function validReauthenticationAttempt(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

/** A completion message is only a hint to fetch /auth/me, never authentication. */
export function isReauthenticationMessage(
  event: { origin: string; source: unknown; data: unknown },
  origin: string,
  popup: unknown,
  attempt: string,
): boolean {
  if (!popup || event.origin !== origin || event.source !== popup || !validReauthenticationAttempt(attempt)) return false;
  const data = event.data;
  return Boolean(data && typeof data === "object" &&
    (data as { type?: unknown }).type === reauthenticationMessageType &&
    (data as { attempt?: unknown }).attempt === attempt);
}

type MonitorOptions = {
  load(signal: AbortSignal): Promise<Session>;
  unauthorized(error: unknown): boolean;
  message(error: unknown): string;
  changed(state: SessionState): void;
  now?(): number;
};

/** Owns request ordering independently of React, including non-cooperative late responses. */
export function createSessionMonitor(options: MonitorOptions) {
  let state = initialSessionState;
  let seenAccount = false;
  let stopped = false;
  let revision = 0;
  let controller: AbortController | null = null;
  let pending: Promise<void> | null = null;
  const now = options.now ?? Date.now;
  const publish = (next: SessionState) => {
    state = next;
    if (!stopped) options.changed(next);
  };
  const cancel = () => {
    revision++;
    controller?.abort();
    controller = null;
    pending = null;
  };
  const expire = () => {
    if (stopped) return;
    cancel();
    advanceSessionRequestEpoch();
    publish({ status: seenAccount ? "expired" : "guest", session: null, error: "", checking: false });
  };
  const expireIfNeeded = (): boolean => {
    const expires = sessionExpiry(state.session);
    if (expires !== null && expires <= now()) { expire(); return true; }
    return false;
  };
  const refresh = (force = false): Promise<void> => {
    if (stopped) return Promise.resolve();
    expireIfNeeded();
    if (pending && !force) return pending;
    if (force) cancel();
    const attempt = ++revision;
    const request = new AbortController();
    controller = request;
    publish({ ...state, checking: true });
    pending = Promise.resolve().then(() => options.load(request.signal)).then(session => {
      if (stopped || request.signal.aborted || attempt !== revision) return;
      const expires = sessionExpiry(session);
      seenAccount = true;
      if (expires !== null && expires <= now()) {
        advanceSessionRequestEpoch();
        publish({ status: "expired", session: null, error: "", checking: false });
        return;
      }
      if (state.status !== "authenticated" || !sameSessionOwner(state.session, session) || state.session?.csrfToken !== session.csrfToken) {
        advanceSessionRequestEpoch();
      } else {
        const previousExpiry = sessionExpiry(state.session);
        // Server renewal preserves this cookie and CSRF token. Fence a late old
        // 401, while letting an upload or post continue with the same authority.
        if (expires !== null && previousExpiry !== null && expires > previousExpiry) requestEpoch++;
      }
      publish({ status: "authenticated", session, error: "", checking: false });
    }).catch(error => {
      if (stopped || request.signal.aborted || attempt !== revision) return;
      advanceSessionRequestEpoch();
      publish(options.unauthorized(error)
        ? { status: seenAccount ? "expired" : "guest", session: null, error: "", checking: false }
        : { status: "error", session: null, error: options.message(error), checking: false });
    }).finally(() => {
      if (attempt === revision) { controller = null; pending = null; }
    });
    return pending;
  };
  return {
    getState: () => state,
    refresh,
    expire,
    expireIfNeeded,
    stop() { stopped = true; cancel(); },
  };
}
