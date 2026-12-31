"use client";
import { useEffect, useState } from "react";
import { useSession } from "./session";
import { takeTwoStepOutcome, twoStepDue, twoStepKey, twoStepMessage, twoStepPath, type TwoStepOutcome } from "./two-step";
import "./two-step.css";

/**
 * Suggests two-step sign-in to someone who signed in with only a password, also while they act for an
 * organisation: it protects the person. It is set up at AccessLobby in this tab, and the person comes back
 * here (M-225). It never stops anyone, and "Not now" hides it for a week.
 */
export function TwoStepReminder() {
  const { session } = useSession();
  const [due, setDue] = useState(false);
  const [outcome, setOutcome] = useState<TwoStepOutcome | null>(null);
  const [leaving, setLeaving] = useState(false);
  const user = session?.user.id;
  const url = session?.twoStepUrl;
  useEffect(() => {
    // Not before we know who is here: a session that ran out meanwhile first returns quietly, with this address.
    if (!user) return;
    const { outcome: ended, rest } = takeTwoStepOutcome(location.href);
    if (!ended) return;
    setOutcome(ended);
    history.replaceState(history.state, "", rest);
  }, [user]);
  useEffect(() => {
    if (!leaving) return;
    // Back can show this page as it was left, and somebody can stop a slow page.
    const shown = () => setLeaving(false);
    const timer = setTimeout(shown, 10_000);
    window.addEventListener("pageshow", shown);
    return () => { clearTimeout(timer); window.removeEventListener("pageshow", shown); };
  }, [leaving]);
  useEffect(() => {
    if (!user || !url) { setDue(false); return; }
    try { setDue(twoStepDue(localStorage.getItem(twoStepKey(user)), Date.now())); }
    catch { setDue(false); /* Without storage "Not now" could not be kept, so do not ask. */ }
  }, [user, url]);
  if (!user) return null;
  const message = twoStepMessage(outcome, !!session?.twoStepSet);
  // Somebody who just tried is offered another try, whatever they pressed before.
  const offer = !!url && (due || !!message);
  if (!message && !offer) return null;
  function later() {
    try { localStorage.setItem(twoStepKey(user!), String(Date.now())); } catch { /* Hidden until the next page load. */ }
    setDue(false); setOutcome(null);
  }
  function start() {
    setLeaving(true);
    location.assign(twoStepPath(location.pathname + location.search + location.hash));
  }
  return <section className="ct-two-step" aria-label="Two-step sign-in">
    {message ? <p role="status">{message}</p>
      : <p><strong>Protect your account with two-step sign-in.</strong> A code from your phone keeps others out, even if they know your password.</p>}
    <div>
      {offer && <button type="button" className="ct-button ct-button-soft" disabled={leaving} onClick={start}>{leaving ? "Opening AccessLobby…" : message ? "Try again" : "Turn it on"}</button>}
      {offer && message && <a className="ct-text-link ct-two-step-link" href={url}>Open AccessLobby</a>}
      {offer ? <button type="button" className="ct-text-button" onClick={later}>Not now</button>
        : <button type="button" className="ct-text-button" onClick={() => setOutcome(null)}>Close</button>}
    </div>
  </section>;
}
