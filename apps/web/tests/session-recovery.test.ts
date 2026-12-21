import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { api, ApiError } from "../src/features/connected/api.ts";
import type { Session } from "../src/features/connected/contracts.ts";
import {
  accountRecoveryView, createSessionMonitor, initialSessionState, isReauthenticationMessage,
  reauthenticationMessageType, sameSessionOwner, sessionExpiry, sessionOwnerKey,
  sessionRequestEpoch, sessionWorkEpoch, validReauthenticationAttempt, type SessionState,
} from "../src/features/connected/session-recovery.ts";

function session(changes: Partial<Session> = {}): Session {
  return {
    account: { id: "account-a", displayName: "Member", kind: "personal", plan: "Free" },
    user: { id: "user-a", displayName: "Member" }, csrfToken: "csrf-a",
    capabilities: { publishing: true, media: true, enquiries: true, commerce: false, promotions: false, organizationManagement: false },
    ...changes,
  };
}

function fixture(start = Date.parse("2026-12-10T12:00:00.000Z")) {
  let now = start;
  const requests: { signal: AbortSignal; resolve(value: Session): void; reject(error: unknown): void }[] = [];
  const states: SessionState[] = [];
  const monitor = createSessionMonitor({
    load: signal => new Promise<Session>((resolve, reject) => { requests.push({ signal, resolve, reject }); }),
    unauthorized: error => error === "unauthorized",
    message: error => String(error),
    changed: state => states.push(state),
    now: () => now,
  });
  return { monitor, requests, states, advance: (millis: number) => { now += millis; }, now: () => now };
}

test("draft ownership requires both the verified person and account", () => {
  const original = session();
  const sameOwner = session({ csrfToken: "rotated-csrf" });
  const otherPerson = session({ user: { id: "user-b", displayName: "Other member" } });
  const otherAccount = session({ account: { ...original.account, id: "account-b" } });
  assert.equal(sameSessionOwner(original, sameOwner), true);
  assert.equal(sameSessionOwner(original, otherPerson), false);
  assert.equal(sameSessionOwner(original, otherAccount), false);
  assert.equal(sameSessionOwner(null, original), false);
  assert.equal(sessionOwnerKey(original), sessionOwnerKey(sameOwner));
  assert.notEqual(sessionOwnerKey(original), sessionOwnerKey(otherPerson));
});

test("the retained view stays hidden during expiry, outage and another account's sign-in", () => {
  const original = session();
  const fresh = session({ csrfToken: "fresh-csrf" });
  for (const status of ["loading", "expired", "error", "guest"] as const) {
    const view = accountRecoveryView(original, { status, session: null, checking: false, error: "" });
    assert.equal(view.visible, false);
    assert.equal(view.snapshot, original);
  }
  const resumed = accountRecoveryView(original, { status: "authenticated", session: fresh, checking: false, error: "" });
  assert.equal(resumed.visible, true);
  assert.equal(resumed.snapshot?.csrfToken, "fresh-csrf");
  const other = session({ user: { id: "user-b", displayName: "Another person" }, csrfToken: "other-csrf" });
  const current: SessionState = { status: "authenticated", session: other, checking: false, error: "" };
  const locked = accountRecoveryView(original, current);
  assert.equal(locked.visible, false);
  assert.equal(locked.differentAccount, true);
  assert.equal(locked.snapshot, original);
  const discarded = accountRecoveryView(other, current);
  assert.equal(discarded.visible, true);
  assert.notEqual(sessionOwnerKey(discarded.snapshot!), sessionOwnerKey(original));
});

test("ordinary checks are deduplicated and keep the current view while the check runs", async () => {
  const { monitor, requests } = fixture();
  const first = monitor.refresh();
  assert.equal(monitor.refresh(), first);
  await Promise.resolve();
  assert.equal(requests.length, 1);
  const original = session();
  requests[0].resolve(original);
  await first;
  const epoch = sessionRequestEpoch();
  const work = sessionWorkEpoch();
  const refresh = monitor.refresh();
  assert.equal(monitor.getState().status, "authenticated");
  assert.equal(monitor.getState().session, original);
  assert.equal(monitor.getState().checking, true);
  assert.equal(monitor.refresh(), refresh);
  await Promise.resolve();
  requests[1].resolve(session());
  await refresh;
  assert.equal(monitor.getState().checking, false);
  assert.equal(sessionRequestEpoch(), epoch);
  assert.equal(sessionWorkEpoch(), work);
  monitor.stop();
});

test("renewal fences a late old 401 without invalidating an in-flight upload or post", async () => {
  const f = fixture();
  const initial = f.monitor.refresh();
  await Promise.resolve();
  const original = session({ expiresAt: new Date(f.now() + 60000).toISOString() });
  f.requests[0].resolve(original);
  await initial;
  const responseEpoch = sessionRequestEpoch();
  const workEpoch = sessionWorkEpoch();
  const originalFetch = globalThis.fetch;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const events: CustomEvent[] = [];
  let respond!: (response: Response) => void;
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    dispatchEvent(event: CustomEvent) { events.push(event); return true; },
  } });
  try {
    globalThis.fetch = async () => new Promise<Response>(resolve => { respond = resolve; });
    const oldRequest = api("/api/media");
    const failure = assert.rejects(oldRequest, (error: unknown) => error instanceof ApiError && error.status === 401);
    const renewed = f.monitor.refresh();
    await Promise.resolve();
    const extended = session({ expiresAt: new Date(f.now() + 300000).toISOString() });
    f.requests[1].resolve(extended);
    await renewed;
    assert.equal(sessionRequestEpoch(), responseEpoch + 1);
    assert.equal(sessionWorkEpoch(), workEpoch, "same identity and CSRF keep active upload/post guards valid");
    assert.equal(f.monitor.getState().status, "authenticated");
    assert.equal(f.monitor.getState().session, extended);
    respond(Response.json({ message: "The old session expired" }, { status: 401 }));
    await failure;
    assert.equal(events.length, 1);
    assert.equal(events[0].detail.epoch, responseEpoch);
    assert.notEqual(events[0].detail.epoch, sessionRequestEpoch(), "the provider ignores this old response epoch");
    assert.equal(sessionWorkEpoch(), workEpoch);
    const unchanged = f.monitor.refresh();
    await Promise.resolve();
    f.requests[2].resolve(session({ expiresAt: extended.expiresAt }));
    await unchanged;
    assert.equal(sessionRequestEpoch(), responseEpoch + 1, "an unchanged passive check advances neither counter");
    assert.equal(sessionWorkEpoch(), workEpoch);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
    f.monitor.stop();
  }
});

test("credential and owner changes invalidate work as well as old responses", async () => {
  const f = fixture();
  const first = f.monitor.refresh();
  await Promise.resolve();
  f.requests[0].resolve(session());
  await first;
  const candidates = [
    session({ csrfToken: "new-csrf" }),
    session({ csrfToken: "new-csrf", user: { id: "user-b", displayName: "Other member" } }),
    session({ csrfToken: "new-csrf", user: { id: "user-b", displayName: "Other member" }, account: { id: "account-b", displayName: "Other account", kind: "personal", plan: "Free" } }),
  ];
  for (const candidate of candidates) {
    const responses = sessionRequestEpoch(), work = sessionWorkEpoch();
    const check = f.monitor.refresh();
    await Promise.resolve();
    f.requests.at(-1)!.resolve(candidate);
    await check;
    assert.equal(sessionRequestEpoch(), responses + 1);
    assert.equal(sessionWorkEpoch(), work + 1);
  }
  f.monitor.stop();
});

test("401 distinguishes a guest from an expired account and invalidates pending checks", async () => {
  const { monitor, requests } = fixture();
  const initial = monitor.refresh();
  await Promise.resolve();
  requests[0].reject("unauthorized");
  await initial;
  assert.equal(monitor.getState().status, "guest");
  const signedIn = monitor.refresh();
  await Promise.resolve();
  requests[1].resolve(session());
  await signedIn;
  const old = monitor.refresh();
  await Promise.resolve();
  const epoch = sessionRequestEpoch();
  const work = sessionWorkEpoch();
  monitor.expire();
  assert.equal(requests[2].signal.aborted, true);
  assert.equal(monitor.getState().status, "expired");
  assert.equal(monitor.getState().session, null);
  assert.ok(sessionRequestEpoch() > epoch);
  assert.equal(sessionWorkEpoch(), work + 1);
  requests[2].resolve(session()); // A transport which ignores abort still cannot revive the snapshot.
  await old;
  assert.equal(monitor.getState().status, "expired");
  monitor.stop();
});

test("a late old response cannot overwrite the result of a newer sign-in check", async () => {
  const { monitor, requests } = fixture();
  const old = monitor.refresh();
  await Promise.resolve();
  const newest = monitor.refresh(true);
  await Promise.resolve();
  assert.equal(requests[0].signal.aborted, true);
  requests[1].resolve(session({ csrfToken: "new-session" }));
  await newest;
  requests[0].reject("unauthorized");
  await old;
  assert.equal(monitor.getState().status, "authenticated");
  assert.equal(monitor.getState().session?.csrfToken, "new-session");
  monitor.stop();
});

test("known expiry locks exactly at its deadline and rejects an already-expired response", async () => {
  const f = fixture();
  const first = f.monitor.refresh();
  await Promise.resolve();
  const expiring = session({ expiresAt: new Date(f.now() + 1000).toISOString() });
  f.requests[0].resolve(expiring);
  await first;
  f.advance(999);
  assert.equal(f.monitor.expireIfNeeded(), false);
  f.advance(1);
  assert.equal(f.monitor.expireIfNeeded(), true);
  assert.equal(f.monitor.getState().session, null);
  const stale = f.monitor.refresh();
  await Promise.resolve();
  f.requests[1].resolve(expiring);
  await stale;
  assert.equal(f.monitor.getState().status, "expired");
  const renewed = f.monitor.refresh();
  await Promise.resolve();
  f.requests[2].resolve(session({ expiresAt: new Date(f.now() + 60000).toISOString(), csrfToken: "renewed-csrf" }));
  await renewed;
  assert.equal(f.monitor.getState().status, "authenticated");
  assert.equal(f.monitor.getState().session?.csrfToken, "renewed-csrf");
  f.monitor.stop();
});

test("an outage suspends the view without reporting a confirmed expiry; recovery can restore it", async () => {
  const { monitor, requests } = fixture();
  const initial = monitor.refresh();
  await Promise.resolve();
  requests[0].resolve(session());
  await initial;
  const failed = monitor.refresh();
  await Promise.resolve();
  requests[1].reject("Connection unavailable");
  await failed;
  assert.deepEqual(monitor.getState(), { status: "error", session: null, error: "Connection unavailable", checking: false });
  const retry = monitor.refresh();
  await Promise.resolve();
  requests[2].resolve(session());
  await retry;
  assert.equal(monitor.getState().status, "authenticated");
  monitor.stop();
});

test("stopping a monitor aborts work and prevents a late React update", async () => {
  const { monitor, requests, states } = fixture();
  const pending = monitor.refresh();
  await Promise.resolve();
  const count = states.length;
  monitor.stop();
  assert.equal(requests[0].signal.aborted, true);
  requests[0].resolve(session());
  await pending;
  await monitor.refresh();
  assert.equal(states.length, count);
  assert.equal(requests.length, 1);
});

test("completion notifications require the exact origin, popup and attempt and contain no authority", () => {
  const popup = {};
  const attempt = "b3216c44-e38f-441e-85de-5e3b2a5f50c3";
  const origin = "https://matlao.example";
  const event = { origin, source: popup, data: { type: reauthenticationMessageType, attempt } };
  assert.equal(isReauthenticationMessage(event, origin, popup, attempt), true);
  assert.equal(isReauthenticationMessage({ ...event, origin: "https://other.example" }, origin, popup, attempt), false);
  assert.equal(isReauthenticationMessage({ ...event, source: {} }, origin, popup, attempt), false);
  assert.equal(isReauthenticationMessage({ ...event, data: { type: reauthenticationMessageType, attempt: "wrong" } }, origin, popup, attempt), false);
  assert.equal(isReauthenticationMessage(event, origin, null, attempt), false);
  assert.equal(isReauthenticationMessage({ ...event, data: null }, origin, popup, attempt), false);
  assert.equal(validReauthenticationAttempt("https://other.example"), false);
  assert.equal(validReauthenticationAttempt(attempt), true);
  assert.equal(initialSessionState.session, null);
});

test("older session responses remain compatible and malformed deadlines cannot stay authenticated", () => {
  assert.equal(sessionExpiry(session()), null);
  assert.equal(sessionExpiry(null), null);
  assert.equal(sessionExpiry(session({ expiresAt: "bad" })), 0);
  assert.equal(sessionExpiry(session({ expiresAt: "" })), 0);
});

test("a hidden tab checks in only inside the server's renewal window", async () => {
  const { renewalSoon, RENEWAL_WINDOW_MS } = await import("../src/features/connected/session-recovery.ts");
  const now = Date.parse("2026-12-12T20:30:00.000Z");
  const at = (ms: number) => ({ expiresAt: new Date(now + ms).toISOString() }) as unknown as Session;
  assert.equal(RENEWAL_WINDOW_MS, 5 * 60 * 1000);
  assert.equal(renewalSoon(at(4 * 60 * 1000), now), true);
  assert.equal(renewalSoon(at(6 * 60 * 1000), now), false);
  assert.equal(renewalSoon(at(-1000), now), false, "an expired session waits for the person");
  assert.equal(renewalSoon(null, now), false);
});

test("the session timer asks every 5 minutes while visible and every tick inside the renewal window", async () => {
  const { sessionTickDue, SESSION_TICK_MS, VISIBLE_CHECK_MS, RENEWAL_WINDOW_MS } = await import("../src/features/connected/session-recovery.ts");
  const now = Date.parse("2026-12-21T09:00:00.000Z");
  const at = (ms: number) => ({ expiresAt: new Date(now + ms).toISOString() }) as unknown as Session;
  assert.equal(SESSION_TICK_MS, 30 * 1000);
  assert.equal(VISIBLE_CHECK_MS, 5 * 60 * 1000);
  // At least three ticks fit in the server's smallest renewal window (90 s) and ten in the usual one.
  assert.ok(90000 / SESSION_TICK_MS >= 3 && RENEWAL_WINDOW_MS / SESSION_TICK_MS >= 10);
  const signedIn = (session: Session | null) => ({ status: "authenticated" as const, session });
  const later = signedIn(at(60 * 60 * 1000));
  assert.equal(sessionTickDue(later, false, now - 60 * 1000, now), false, "visible, checked a minute ago");
  assert.equal(sessionTickDue(later, false, now - VISIBLE_CHECK_MS, now), true, "visible, five minutes since the last check");
  assert.equal(sessionTickDue(later, true, now - 60 * 60 * 1000, now), false, "hidden and far from expiry: no request");
  assert.equal(sessionTickDue(signedIn(at(4 * 60 * 1000)), true, now - 1000, now), true, "hidden inside the renewal window");
  assert.equal(sessionTickDue(signedIn(at(4 * 60 * 1000)), false, now - 1000, now), true, "visible inside the renewal window");
  assert.equal(sessionTickDue(signedIn(null), false, now - VISIBLE_CHECK_MS, now), true, "an older server without expiresAt is still checked");
  const source = readFileSync(new URL("../src/features/connected/session.tsx", import.meta.url), "utf8");
  assert.match(source, /setInterval\(tick, SESSION_TICK_MS\)/);
  for (const event of ["focus", "pageshow", "online"]) assert.match(source, new RegExp('window.addEventListener\\("' + event + '", check\\)'));
  assert.match(source, /document.addEventListener\("visibilitychange", check\)/);
});

test("after a failed session check a visible tab asks again on every tick, and the renewal window still counts", async () => {
  const { sessionTickDue, sessionWakeDue, plannedExpiry, SESSION_TICK_MS } = await import("../src/features/connected/session-recovery.ts");
  const now = Date.parse("2026-12-21T09:00:00.000Z");
  const failed = { status: "error" as const, session: null };
  const loading = { status: "loading" as const, session: null };
  // Checked just now (the failed request set lastCheck), session far from expiry or unknown.
  assert.equal(sessionTickDue(failed, false, now - SESSION_TICK_MS, now), true, "visible after an error: every tick");
  assert.equal(sessionTickDue(loading, false, now - SESSION_TICK_MS, now), true, "visible while still loading: every tick");
  assert.equal(sessionTickDue(failed, true, now - SESSION_TICK_MS, now), false, "hidden after an error, no known expiry: waits for the tab");
  // A /api/auth/me failure inside the renewal window: the last confirmed expiry keeps a hidden tab asking too.
  const soon = now + 2 * 60 * 1000;
  assert.equal(plannedExpiry(failed, soon), soon);
  assert.equal(sessionTickDue(failed, true, now - 1000, now, soon), true, "hidden, failed inside the renewal window");
  assert.equal(sessionWakeDue(failed, true, now, soon), true);
  assert.equal(sessionTickDue(failed, true, now - 1000, now, now + 60 * 60 * 1000), false, "hidden, failed far from expiry");
  // The last known expiry is only for a failed check, never for a member who signed out.
  assert.equal(plannedExpiry({ status: "guest", session: null }, soon), null);
  assert.equal(plannedExpiry({ status: "expired", session: null }, soon), null);
  // Simulate an idle visible tab: the check fails 60 s before expiry; the next tick (30 s later) retries.
  const lastCheck = now;
  const tick = now + SESSION_TICK_MS;
  assert.equal(sessionTickDue(failed, false, lastCheck, tick, now + 60 * 1000), true);
  const source = readFileSync(new URL("../src/features/connected/session.tsx", import.meta.url), "utf8");
  assert.match(source, /sessionTickDue\(sessionMonitor\.getState\(\), document\.hidden, lastCheck, Date\.now\(\), lastKnownExpiry\)/);
  assert.match(source, /if \(next\.status === "authenticated"\) lastKnownExpiry = sessionExpiry\(next\.session\);/);
  assert.match(source, /else if \(next\.status === "guest" \|\| next\.status === "expired"\) lastKnownExpiry = null;/);
});
