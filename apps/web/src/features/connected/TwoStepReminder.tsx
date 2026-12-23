"use client";
import { useEffect, useState } from "react";
import { useSession } from "./session";
import { twoStepDue, twoStepKey } from "./two-step";

/**
 * Suggests two-step sign-in to someone who signed in with only a password. AccessLobby owns the
 * setting, so this only links there. It never stops anyone, and "Not now" hides it for a week.
 */
export function TwoStepReminder() {
  const { session } = useSession();
  const [due, setDue] = useState(false);
  const user = session?.user.id;
  const url = session?.account.kind === "personal" ? session.twoStepUrl : undefined;
  useEffect(() => {
    if (!user || !url) { setDue(false); return; }
    try { setDue(twoStepDue(localStorage.getItem(twoStepKey(user)), Date.now())); }
    catch { setDue(false); /* Without storage "Not now" could not be kept, so do not ask. */ }
  }, [user, url]);
  if (!due || !user || !url) return null;
  function later() {
    try { localStorage.setItem(twoStepKey(user!), String(Date.now())); } catch { /* Hidden until the next page load. */ }
    setDue(false);
  }
  return <section className="ct-two-step" aria-label="Two-step sign-in">
    <p><strong>Protect your account with two-step sign-in.</strong> A code from your phone keeps others out, even if they know your password.</p>
    <div><a className="ct-button ct-button-soft" href={url} target="_blank" rel="noopener noreferrer">Turn it on<span className="sf-sr"> (opens AccessLobby)</span></a>
      <button type="button" className="ct-text-button" onClick={later}>Not now</button></div>
  </section>;
}
