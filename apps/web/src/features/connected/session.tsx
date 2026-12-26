"use client";
import { Activity, Suspense, createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { api, ApiError, errorText } from "./api";
import { parseSession, type Session } from "./contracts";
import { passwordCheckPath, quietReturnPath, routeReturnTo, signInPath } from "./mode";
import { useRouteReturn } from "./route-return";
import { GuestActions, guestPrompt } from "./guest-prompt";
import {
  accountRecoveryView, createSessionMonitor, initialSessionState, isReauthenticationMessage,
  sameSessionOwner, SESSION_TICK_MS, sessionTickDue, sessionWakeDue, sessionExpiry, sessionOwnerKey, sessionRequestEpoch, type SessionState,
} from "./session-recovery";

type PasswordCheck = "idle" | "needed" | "done";
type SessionContext = SessionState & {
  refresh(): void;
  reauthenticate(options?: { password?: boolean; /** The question that needs the password; only it may act on the answer (M-186). */ asker?: string }): void;
  /** The question whose password window was just completed. */
  confirmedAsker: string;
  passwordCheck: PasswordCheck;
  dismissPasswordCheck(): void;
  reauthenticating: boolean;
  reauthenticationError: string;
  reauthenticationUrl: string;
};
/** The token's first part belongs to the sign-in; the rest names the account it acts for. */
export const signInPart = (token: string | null | undefined) => token?.split(".")[0] ?? null;
const completionPath = "/auth-complete/";
const Context = createContext<SessionContext>({
  ...initialSessionState, refresh() {}, reauthenticate() {}, passwordCheck: "idle", dismissPasswordCheck() {}, confirmedAsker: "", reauthenticating: false,
  reauthenticationError: "", reauthenticationUrl: signInPath(completionPath),
});
type PendingSignIn = { popup: Window | null; attempt: string; started: number; previousCsrf: string | null; asker: string };

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(initialSessionState);
  const [reauthenticating, setReauthenticating] = useState(false);
  const [reauthenticationError, setReauthenticationError] = useState("");
  const [reauthenticationUrl, setReauthenticationUrl] = useState(signInPath(completionPath));
  const [passwordCheck, setPasswordCheck] = useState<PasswordCheck>("idle");
  const dismissPasswordCheck = useCallback(() => setPasswordCheck("idle"), []);
  const [confirmedAsker, setConfirmedAsker] = useState("");
  const monitor = useRef<ReturnType<typeof createSessionMonitor> | null>(null);
  const pendingSignIn = useRef<PendingSignIn | null>(null);
  const firstLoad = useRef(true);
  const refresh = useCallback(() => { void monitor.current?.refresh(true); }, []);
  const reauthenticate = useCallback((options?: { password?: boolean; asker?: string }) => {
    setConfirmedAsker("");
    // The latest question asked is the one that is answered.
    if (pendingSignIn.current) pendingSignIn.current.asker = options?.asker ?? "";
    if (pendingSignIn.current) {
      try {
        if (pendingSignIn.current.popup && !pendingSignIn.current.popup.closed) {
          pendingSignIn.current.popup.focus();
          void monitor.current?.refresh();
          return;
        }
      } catch { /* A closed or severed window can be replaced by this explicit click. */ }
    }
    const attempt = crypto.randomUUID();
    const url = (options?.password ? passwordCheckPath : signInPath)(completionPath + "?attempt=" + attempt);
    setReauthenticationUrl(url);
    setReauthenticationError("");
    let popup: Window | null = null;
    try { popup = window.open(url, "_blank", "popup,width=540,height=720"); }
    catch { /* The separate-tab link remains available. */ }
    pendingSignIn.current = {
      popup, attempt, started: Date.now(), previousCsrf: monitor.current?.getState().session?.csrfToken ?? null, asker: options?.asker ?? "",
    };
    setReauthenticating(true);
    if (!popup) setReauthenticationError("The sign-in window could not be opened. Use the link below to sign in in a new tab, then return here.");
  }, []);

  useEffect(() => {
    let lastKnownExpiry: number | null = null;
    const sessionMonitor = createSessionMonitor({
      load: async signal => {
        const first = firstLoad.current;
        firstLoad.current = false;
        try { return parseSession(await api<unknown>("/api/auth/me", { signal })); }
        catch (error) {
          // M-051: only when a page opens, never mid-page where unsent work could be lost.
          // The server offers this once; a declined quiet return removes the ended session.
          if (first && error instanceof ApiError && error.code === "session_resumable" && !location.pathname.startsWith(completionPath)) {
            location.replace(quietReturnPath(routeReturnTo(location.pathname, location.search, location.hash)));
            return new Promise<never>(() => {});
          }
          throw error;
        }
      },
      unauthorized: error => error instanceof ApiError && error.status === 401,
      message: errorText,
      changed: next => {
        // Kept through a failed check, so the renewal window still counts (see sessionTickDue).
        if (next.status === "authenticated") lastKnownExpiry = sessionExpiry(next.session);
        else if (next.status === "guest" || next.status === "expired") lastKnownExpiry = null;
        setState(next);
        const pending = pendingSignIn.current;
        if (pending && next.status === "authenticated" && signInPart(next.session?.csrfToken) !== signInPart(pending.previousCsrf)) {
          pendingSignIn.current = null;
          setConfirmedAsker(pending.asker);
          setReauthenticating(false);
          setReauthenticationError("");
          setPasswordCheck(current => current === "needed" ? "done" : current);
        }
      },
    });
    monitor.current = sessionMonitor;
    let lastCheck = Date.now();
    const ask = () => { lastCheck = Date.now(); void sessionMonitor.refresh(); };
    // Focus, return to the tab, pageshow and reconnecting ask at once.
    const check = () => {
      sessionMonitor.expireIfNeeded();
      // Hidden tabs check in near expiry too, so switching tabs does not end the sign-in.
      if (sessionWakeDue(sessionMonitor.getState(), document.hidden, Date.now(), lastKnownExpiry)) ask();
    };
    // The timer asks every 5 minutes while visible, every 30 seconds inside the renewal window
    // (hidden or not) and while visible with no confirmed session (loading or a failed check),
    // and never otherwise while hidden.
    const tick = () => {
      sessionMonitor.expireIfNeeded();
      if (sessionTickDue(sessionMonitor.getState(), document.hidden, lastCheck, Date.now(), lastKnownExpiry)) ask();
    };
    const expire = (event: Event) => {
      const epoch = (event as CustomEvent<{ epoch?: number }>).detail?.epoch;
      if (epoch !== undefined && epoch !== sessionRequestEpoch()) return;
      sessionMonitor.expire();
    };
    const completed = (event: MessageEvent) => {
      const pending = pendingSignIn.current;
      if (!pending || !isReauthenticationMessage(event, location.origin, pending.popup, pending.attempt)) return;
      // The popup cannot supply an identity, capability or token. Re-read the HttpOnly-cookie session.
      void sessionMonitor.refresh(true);
    };
    const needPassword = () => setPasswordCheck("needed");
    window.addEventListener("matlao:session-expired", expire);
    window.addEventListener("matlao:password-check", needPassword);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    window.addEventListener("online", check);
    window.addEventListener("message", completed);
    document.addEventListener("visibilitychange", check);
    const interval = setInterval(tick, SESSION_TICK_MS);
    const signInPoll = setInterval(() => {
      const pending = pendingSignIn.current;
      if (!pending) return;
      if (Date.now() - pending.started >= 10 * 60 * 1000) {
        pendingSignIn.current = null;
        setReauthenticating(false);
        setReauthenticationError("Sign-in has not been confirmed. You can try again; keep this tab open to retain your work.");
        return;
      }
      // COOP or a browser may remove window.opener. Cookie verification still works without a message.
      void sessionMonitor.refresh();
    }, 3000);
    void sessionMonitor.refresh();

    // A preview installed on this origin must not retain its public export cache.
    if ("serviceWorker" in navigator) void navigator.serviceWorker.getRegistrations().then(registrations => {
      for (const registration of registrations) {
        const worker = registration.active ?? registration.waiting ?? registration.installing;
        if (worker && new URL(worker.scriptURL).origin === location.origin && new URL(worker.scriptURL).pathname === "/sw.js") void registration.unregister();
      }
    }).catch(() => {});
    if ("caches" in window) void caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("mane-atlas-public-v1-")).map(key => caches.delete(key)))).catch(() => {});
    return () => {
      sessionMonitor.stop();
      if (monitor.current === sessionMonitor) monitor.current = null;
      clearInterval(interval);
      clearInterval(signInPoll);
      window.removeEventListener("matlao:session-expired", expire);
      window.removeEventListener("matlao:password-check", needPassword);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("online", check);
      window.removeEventListener("message", completed);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  useEffect(() => {
    const expires = sessionExpiry(state.session);
    if (expires === null) return;
    const timer = setTimeout(() => {
      if (monitor.current?.expireIfNeeded()) void monitor.current.refresh();
    }, Math.max(0, expires - Date.now()));
    return () => clearTimeout(timer);
  }, [state.session]);

  return <Context.Provider value={{ ...state, refresh, reauthenticate, passwordCheck, dismissPasswordCheck, confirmedAsker, reauthenticating, reauthenticationError, reauthenticationUrl }}>{children}</Context.Provider>;
}

/** Shown when the server asks for the password again before a sensitive action (M-045). */
export function PasswordCheckNotice() {
  const { passwordCheck, reauthenticate, reauthenticating, reauthenticationError, reauthenticationUrl, dismissPasswordCheck } = useSession();
  // The button that needs the password is often far down the page, so bring the question into view.
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const show = () => {
      notice.current?.scrollIntoView({ block: "center" });
      notice.current?.focus({ preventScroll: true });
    };
    if (passwordCheck === "needed") show();
    // Asked again while the notice still stands: it has not changed, but the person is elsewhere.
    window.addEventListener("matlao:password-check", show);
    return () => window.removeEventListener("matlao:password-check", show);
  }, [passwordCheck]);
  if (passwordCheck === "idle") return null;
  if (passwordCheck === "done") return <div className="ct-password-check" role="status">
    <p><strong>Password confirmed.</strong> Try the action again. Nothing was changed before you confirmed.</p>
    <button className="ct-text-button" type="button" onClick={dismissPasswordCheck}>Dismiss</button>
  </div>;
  return <div className="ct-password-check" role="alert" ref={notice} tabIndex={-1}>
    <p><strong>Enter your password to continue.</strong> For your safety, Matlao asks again before deleting things, changing plans or staff work. Nothing was changed.</p>
    <div className="ct-actions">
      <button className="ct-button" type="button" onClick={() => reauthenticate({ password: true })}>{reauthenticating ? "Open the password window" : "Enter password"}</button>
      <button className="ct-text-button" type="button" onClick={dismissPasswordCheck}>Not now</button>
    </div>
    {reauthenticating && <p>Finish in the other window, then return to this tab.</p>}
    {reauthenticationError && <p className="ct-error-text">{reauthenticationError}</p>}
    {reauthenticating && <p><a className="ct-text-link" href={reauthenticationUrl} target="_blank" rel="noopener noreferrer">Open it in a new tab instead</a></p>}
  </div>;
}
/** After a sign-in that could not finish, the server sends the person home as a guest (owner, 13 December 2026). */
export function SignInExpiredNotice() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("signin") !== "expired") return;
    setShown(true);
    url.searchParams.delete("signin");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, []);
  if (!shown) return null;
  return <div className="ct-password-check" role="status">
    <p><strong>That sign-in didn’t finish.</strong> You’re browsing as a guest. Sign in again whenever you’re ready.</p>
    <div className="ct-actions">
      <a className="ct-button" href={signInPath("/")}>Sign in</a>
      <button className="ct-text-button" type="button" onClick={() => setShown(false)}>Dismiss</button>
    </div>
  </div>;
}
export const useSession = () => useContext(Context);

function GuestPromptLinks() {
  const to = useRouteReturn();
  const { title, text, staff } = guestPrompt(usePathname() || "/");
  return <div className="ct-empty"><h1>{title}</h1><p>{text}</p><GuestActions to={to} create={!staff} /></div>;
}

function GuestPrompt() {
  return <Suspense fallback={<div className="ct-empty" role="status">Opening sign-in…</div>}><GuestPromptLinks /></Suspense>;
}

function SessionRecovery({ retained = false, differentAccount = false, discard }: { retained?: boolean; differentAccount?: boolean; discard?: () => void }) {
  const { status, error, checking, refresh, reauthenticate, reauthenticating, reauthenticationError, reauthenticationUrl } = useSession();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <section className="ct-empty ct-session-recovery" aria-labelledby="session-recovery-heading">
    <span className="ct-eyebrow">Your Matlao</span>
    <h1 id="session-recovery-heading" ref={heading} tabIndex={-1}>{differentAccount ? "This work belongs to another account." : status === "error" ? "We couldn’t check your session." : "Sign in again to continue."}</h1>
    {differentAccount ? <p>Sign in with the account that started this work to continue. You can also discard the unsent work and start with the account you just signed in to.</p> : <p>{status === "error" ? error : "Your session has ended. Please sign in again before making changes."}</p>}
    {retained && <p className="ct-session-retained">Your unsent details and selected files are kept only in this open tab. Keep it open while you sign in.</p>}
    <div className="ct-actions"><button className="ct-button" type="button" onClick={() => reauthenticate()}>{reauthenticating ? "Open sign-in window" : differentAccount ? "Sign in to the original account" : "Sign in again"}</button><button className="ct-button ct-button-soft" type="button" onClick={refresh} disabled={checking}>{checking ? "Checking…" : "Check again"}</button></div>
    {reauthenticating && <p role="status">Finish signing in in the other window, then return to this tab.</p>}
    {reauthenticationError && <p className="ct-error-text" role="alert">{reauthenticationError}</p>}
    <p><a className="ct-text-link" href={reauthenticationUrl} target="_blank" rel="noopener noreferrer">Open sign-in in a new tab</a></p>
    {differentAccount && discard && <button className="ct-text-button ct-session-discard" type="button" onClick={discard}>Discard unsent work and use this account</button>}
  </section>;
}

/** Retains only this mounted tab's work; hidden children never receive another account's session. */
function RetainedAccountRequired({ children }: { children: ReactNode }) {
  const current = useSession();
  const [retained, setRetained] = useState<Session | null>(current.session);
  const { confirmed, differentAccount, visible, snapshot } = accountRecoveryView(retained, current);
  useEffect(() => {
    if (confirmed && (!retained || sameSessionOwner(retained, confirmed))) setRetained(confirmed);
  }, [confirmed, retained]);
  const fallback = !retained && current.status === "loading"
    ? <div className="ct-empty" role="status">Opening your account…</div>
    : !retained && current.status === "guest"
      ? <GuestPrompt />
      : <SessionRecovery retained={Boolean(retained)} differentAccount={differentAccount} discard={confirmed ? () => setRetained(confirmed) : undefined} />;
  return <>
    {!visible && fallback}
    {snapshot && <Context.Provider value={{ ...current, session: snapshot, status: visible ? "authenticated" : current.status === "authenticated" ? "expired" : current.status }}>
      <Activity mode={visible ? "visible" : "hidden"}><div key={sessionOwnerKey(snapshot)}>{children}</div></Activity>
    </Context.Provider>}
  </>;
}

export function AccountRequired({ children, preserveOnExpiry = false }: { children: ReactNode; preserveOnExpiry?: boolean }) {
  const { status, session } = useSession();
  if (preserveOnExpiry) return <RetainedAccountRequired>{children}</RetainedAccountRequired>;
  if (status === "loading") return <div className="ct-empty" role="status">Opening your account…</div>;
  if (status === "expired" || status === "error") return <SessionRecovery />;
  if (!session) return <GuestPrompt />;
  return <div key={sessionOwnerKey(session)}>{children}</div>;
}
