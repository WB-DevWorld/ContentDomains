"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError, errorText } from "./api";
import { parseSession, type Session } from "./contracts";
import { signInPath } from "./mode";

type SessionState = { status: "loading" | "authenticated" | "guest" | "error"; session: Session | null; error: string };
const initial: SessionState = { status: "loading", session: null, error: "" };
const Context = createContext<SessionState & { refresh(): void }>({ ...initial, refresh() {} });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(initial);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setState(initial);
    api<unknown>("/api/auth/me", { signal: controller.signal })
      .then(value => {
        if (!controller.signal.aborted) setState({ status: "authenticated", session: parseSession(value), error: "" });
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setState(error instanceof ApiError && error.status === 401 ?
          { status: "guest", session: null, error: "" } :
          { status: "error", session: null, error: errorText(error) });
      });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    const expire = () => setState({ status: "guest", session: null, error: "" });
    window.addEventListener("matlao:session-expired", expire);
    // A preview installed on this origin must not retain its public export cache.
    if ("serviceWorker" in navigator) void navigator.serviceWorker.getRegistrations().then(registrations => {
      for (const registration of registrations) {
        const worker = registration.active ?? registration.waiting ?? registration.installing;
        if (worker && new URL(worker.scriptURL).origin === location.origin && new URL(worker.scriptURL).pathname === "/sw.js") void registration.unregister();
      }
    }).catch(() => {});
    if ("caches" in window) void caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("mane-atlas-public-v1-")).map(key => caches.delete(key)))).catch(() => {});
    return () => window.removeEventListener("matlao:session-expired", expire);
  }, []);
  return <Context.Provider value={{ ...state, refresh }}>{children}</Context.Provider>;
}
export const useSession = () => useContext(Context);

export function AccountRequired({ children }: { children: ReactNode }) {
  const { status, session, error, refresh } = useSession();
  if (status === "loading") return <div className="ct-empty" role="status">Opening your account…</div>;
  if (status === "error") return <div className="ct-empty"><h1>Let’s try that again</h1><p role="alert">{error}</p><button className="ct-button" onClick={refresh}>Try again</button></div>;
  if (!session) {
    const to = typeof location === "undefined" ? "/" : location.pathname + location.search;
    return <div className="ct-empty"><span className="ct-eyebrow">Your Matlao</span><h1>Make room for your ideas.</h1><p>Sign in to share posts, keep your media and follow up on enquiries.</p><div className="ct-actions"><a className="ct-button" href={signInPath(to)}>Sign in</a><a className="ct-button ct-button-soft" href={"/api/auth/signup?returnTo=" + encodeURIComponent(to)}>Create an account</a></div></div>;
  }
  return <div key={session.account.id}>{children}</div>;
}
