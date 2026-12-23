"use client";
import { useEffect } from "react";
import { signInPath } from "@/features/connected/mode";
import { useSession } from "@/features/connected/session";
import { reauthenticationMessageType, validReauthenticationAttempt } from "@/features/connected/session-recovery";

export default function AuthenticationComplete() {
  const { status, checking, refresh, error } = useSession();
  useEffect(() => {
    if (status !== "authenticated") return;
    const attempt = new URLSearchParams(location.search).get("attempt");
    if (!validReauthenticationAttempt(attempt)) return;
    try { window.opener?.postMessage({ type: reauthenticationMessageType, attempt }, location.origin); }
    catch { /* The original tab also verifies its cookie on focus and while sign-in is open. */ }
  }, [status]);
  return <section className="ct-empty ct-session-recovery">
    <span className="ct-eyebrow">Your Matlao</span>
    <h1>{status === "authenticated" ? "You’re signed in." : status === "loading" || checking ? "Checking your sign-in…" : "Your sign-in is not confirmed yet."}</h1>
    {status === "authenticated" ? <><p>Return to your original Matlao tab to continue. If it is still paused, choose “Check again” there.</p><button className="ct-button" type="button" onClick={() => window.close()}>Close this window</button><p className="ct-muted">If this window stays open, you can close it yourself.</p></> : <><p role="status">{error || "Keep your original tab open. Your work is waiting there."}</p><button className="ct-button" type="button" disabled={checking} onClick={refresh}>{checking ? "Checking…" : "Check again"}</button>
      {status === "guest" && <p><a className="ct-text-link ct-tap-link" href={signInPath("/auth-complete/" + (typeof location === "undefined" ? "" : location.search))}>Sign in again in this window</a></p>}</>}
  </section>;
}
