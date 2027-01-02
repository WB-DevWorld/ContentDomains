"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { useResource } from "./resource";
import { finishJoiningPath, inviteCodeText, safeReturnTo, signInPath, signupPath } from "./mode";
import { SignupConsent } from "./legal-links";
import { useSession } from "./session";

/**
 * Joining by invitation (M-066). With an invite link it names who invited you (M-090). When
 * sign-up is open, a member's link leads here to Create an account; the link itself is
 * remembered for the new account by the shell (referral.ts). Everybody says here that they are
 * 18 or older, once; the server makes no profile without it (M-238).
 */
export default function JoinMatlao() {
  const search = useSearchParams();
  const { session } = useSession();
  // The page they were on when they chose Create an account: a code takes them back to it.
  const next = safeReturnTo(search.get("next"), true);
  const [code, setCode] = useState(search.get("code") ?? "");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [issue, setIssue] = useState("");
  const [codeIssue, setCodeIssue] = useState("");
  const [adultIssue, setAdultIssue] = useState("");
  const codeBox = useRef<HTMLInputElement>(null);
  const adultBox = useRef<HTMLInputElement>(null);
  const valid = inviteCodeText(code);
  const token = inviteCodeText(search.get("code") ?? "") ?? (/^[A-HJ-NP-Z2-9]{8}$/i.test(search.get("ref") ?? "") ? search.get("ref")!.toUpperCase() : null);
  const inviter = useResource<{ inviterName: string | null }>(token ? "/api/invites/from/" + token : null);
  const mode = useResource<{ inviteOnly: boolean; closed?: boolean }>("/api/signup-mode");
  const name = inviter.data?.inviterName;
  // They already signed in at AccessLobby and only this answer was missing: the server asks for it after the code and
  // the country, and somebody who comes back after their account was deleted needs neither.
  const finishing = search.has("age");
  // Until the rule is read, the address says it: the server sends people here with the reason.
  const open = finishing || (mode.data ? mode.data.inviteOnly === false : search.has("open"));
  const closed = !finishing && (mode.data ? mode.data.closed === true : search.has("closed"));
  function join() {
    // Read from the box itself: it may have been ticked before the page's scripts arrived.
    const adult = adultBox.current?.checked === true, noCode = !open && !valid;
    setCodeIssue(!noCode ? "" : code.trim() ? "That doesn’t look like an invite code. It has 10 letters and numbers, like the one in your invite." : "Enter your invite code.");
    setAdultIssue(adult ? "" : "Matlao is only for people who are 18 or older. Tick the box if you are.");
    if (noCode) { codeBox.current?.focus(); return; }
    if (!adult) { adultBox.current?.focus(); return; }
    location.assign((finishing ? finishJoiningPath : signupPath)(next, valid ?? undefined, true));
  }
  async function listMe() {
    if (busy) return;
    setBusy(true); setIssue(""); setNote("");
    try {
      // No account yet, so no CSRF token: the waitlist takes only an email and answers the same way every time.
      const response = await fetch("/api/waitlist", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ email }), credentials: "same-origin" });
      if (response.status === 400) { setIssue("Enter a valid email address."); return; }
      if (!response.ok) { setIssue(response.status === 429 ? "The waitlist is busy. Try again later." : "Couldn't add you just now. Try again."); return; }
      setNote(closed ? "You're on the list. We'll email you." : "You're on the list. We'll email your invite code, possibly within hours."); setEmail("");
    } catch { setIssue("Couldn't reach Matlao. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  if (session) return <section className="ct-join ct-session-recovery" aria-labelledby="join-heading">
    <span className="ct-eyebrow">Join Matlao</span>
    <h1 id="join-heading">You’re already a member.</h1>
    <p>You’re signed in as {session.account.displayName}. To bring a friend, send them an invite from your account page.</p>
    <div className="ct-actions"><Link className="ct-button" href={next}>{next === "/" ? "Open the feed" : "Continue"}</Link><Link className="ct-button ct-button-soft" href="/account/">Account and settings</Link></div>
  </section>;
  return <section className="ct-join ct-session-recovery" aria-labelledby="join-heading">
    <span className="ct-eyebrow">{name ? "You're invited" : "Join Matlao"}</span>
    <h1 id="join-heading">{finishing && !closed ? "One more step to join." : name ? `${name} invited you to Matlao.` : open ? "Join Matlao." : closed ? "Matlao isn’t open in your country yet." : "Matlao is invite only for now."}</h1>
    <p>Share the looks you love, keep your ideas together and follow the people behind them.</p>
    {closed && <p role="status">{name ? "Matlao isn’t open to new members in your country yet, so an invite can’t be used there. " : ""}{search.has("closed") ? "Nothing was changed. " : ""}Leave your email below and we’ll let you know when it opens.</p>}
    {!closed && search.has("needed") && <p role="status">To create a Matlao profile you need an invite code from a member that hasn’t been used yet. Your AccessLobby account is fine and nothing was changed.</p>}
    {!closed && finishing && <p role="status">Your AccessLobby account is ready. Matlao makes your profile once you say that you are 18 or older.</p>}
    {!closed && <form className="ct-confirm" action="/join/" method="get" onSubmit={event => { event.preventDefault(); join(); }}>
      {/* Sent before the scripts arrived, the form comes back here with everything but the answer, which is never taken from an address. */}
      {[...search].filter(([name]) => open || name !== "code").map(([name, value], index) => <input key={index} type="hidden" name={name} value={value} />)}
      {!open && <label className="ct-field">Invite code<input ref={codeBox} name="code" value={code} onChange={event => { setCode(event.target.value); setCodeIssue(""); }} aria-invalid={codeIssue ? true : undefined} aria-describedby={codeIssue ? "join-code-issue" : undefined} autoComplete="off" spellCheck={false} placeholder="10 letters and numbers" /></label>}
      {codeIssue && <p id="join-code-issue" className="ct-error-text" role="alert">{codeIssue}</p>}
      <label className="ct-check"><input ref={adultBox} type="checkbox" required onInvalid={event => { event.preventDefault(); join(); }} onChange={() => setAdultIssue("")} aria-invalid={adultIssue ? true : undefined} aria-describedby={adultIssue ? "join-adult-issue" : undefined} /> I am 18 or older</label>
      {adultIssue && <p id="join-adult-issue" className="ct-error-text" role="alert">{adultIssue}</p>}
      <div className="ct-actions"><button className="ct-button" type="submit">{finishing ? "Finish joining" : open ? "Create an account" : "Join with this code"}</button></div>
    </form>}
    {!closed && <SignupConsent />}
    {!open && <form className="ct-confirm" onSubmit={event => { event.preventDefault(); void listMe(); }}>
      {!closed && <p>No code yet? Leave your email and we'll send one when there's a place. Can be as early as a few days or some hours from now.</p>}
      <label className="ct-field">Email<input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required /></label>
      <div className="ct-actions"><button className="ct-button ct-button-soft" type="submit" disabled={busy || !email}>{busy ? "Adding…" : closed ? "Tell me when it opens" : "Join the waitlist"}</button></div>
      {note && <p role="status">{note}</p>}
      {issue && <p role="alert">{issue}</p>}
    </form>}
    <p>Already a member? <a className="ct-text-link" href={signInPath(next)}>Sign in</a> · <Link className="ct-text-link" href="/">Keep exploring</Link></p>
  </section>;
}
