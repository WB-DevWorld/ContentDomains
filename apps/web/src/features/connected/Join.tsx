"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useResource } from "./resource";
import { inviteCodeText, signInPath, signupPath } from "./mode";
import { SignupConsent } from "./legal-links";

/**
 * Joining by invitation (M-066). With an invite link it names who invited you (M-090). When
 * sign-up is open, a member's link goes straight to Create an account; the link itself is
 * remembered for the new account by the shell (referral.ts).
 */
export default function JoinMatlao() {
  const search = useSearchParams();
  const [code, setCode] = useState(search.get("code") ?? "");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [issue, setIssue] = useState("");
  const valid = inviteCodeText(code);
  const token = inviteCodeText(search.get("code") ?? "") ?? (/^[A-HJ-NP-Z2-9]{8}$/i.test(search.get("ref") ?? "") ? search.get("ref")!.toUpperCase() : null);
  const inviter = useResource<{ inviterName: string | null }>(token ? "/api/invites/from/" + token : null);
  const mode = useResource<{ inviteOnly: boolean; closed?: boolean }>("/api/signup-mode");
  const name = inviter.data?.inviterName;
  const open = mode.data?.inviteOnly === false;
  async function listMe() {
    if (busy) return;
    setBusy(true); setIssue(""); setNote("");
    try {
      // No account yet, so no CSRF token: the waitlist takes only an email and answers the same way every time.
      const response = await fetch("/api/waitlist", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ email }), credentials: "same-origin" });
      if (response.status === 400) { setIssue("Enter a valid email address."); return; }
      if (!response.ok) { setIssue(response.status === 429 ? "The waitlist is busy. Try again later." : "Couldn't add you just now. Try again."); return; }
      setNote("You're on the list. We'll email your invite code, possibly within hours."); setEmail("");
    } catch { setIssue("Couldn't reach Matlao. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  return <section className="ct-join ct-session-recovery" aria-labelledby="join-heading">
    <span className="ct-eyebrow">{name ? "You're invited" : "Join Matlao"}</span>
    <h1 id="join-heading">{name ? `${name} invited you to Matlao.` : open ? "Join Matlao." : "Matlao is invite only for now."}</h1>
    <p>Share the looks you love, keep your ideas together and follow the people behind them.</p>
    {(search.has("closed") || mode.data?.closed) && <p role="status">Matlao isn’t open to new members in your country yet. Leave your email below and we’ll let you know when it is. Nothing was changed.</p>}
    {search.has("needed") && <p role="status">To create a Matlao profile you need an invite code from a member. Your AccessLobby account is fine and nothing was changed.</p>}
    {open
      ? <div className="ct-actions"><a className="ct-button" href={signupPath("/")}>Create an account</a></div>
      : <form className="ct-confirm" onSubmit={event => { event.preventDefault(); if (valid) location.assign(signupPath("/", valid)); }}>
        <label className="ct-field">Invite code<input value={code} onChange={event => setCode(event.target.value)} autoComplete="off" spellCheck={false} placeholder="10 letters and numbers" /></label>
        <div className="ct-actions"><button className="ct-button" type="submit" disabled={!valid}>Join with this code</button></div>
      </form>}
    <SignupConsent />
    {!open && <form className="ct-confirm" onSubmit={event => { event.preventDefault(); void listMe(); }}>
      <p>No code yet? Leave your email and we'll send one when there's a place. Can be as early as a few days or some hours from now.</p>
      <label className="ct-field">Email<input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required /></label>
      <div className="ct-actions"><button className="ct-button ct-button-soft" type="submit" disabled={busy || !email}>{busy ? "Adding…" : "Join the waitlist"}</button></div>
      {note && <p role="status">{note}</p>}
      {issue && <p role="alert">{issue}</p>}
    </form>}
    <p>Already a member? <a className="ct-text-link" href={signInPath("/")}>Sign in</a> · <Link className="ct-text-link" href="/">Keep exploring</Link></p>
  </section>;
}
