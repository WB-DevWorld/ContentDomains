"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { passwordCheckPath } from "./mode";
import { useResource } from "./resource";

// Shown when AccessLobby returns someone to Matlao but the sign-in cannot finish (M-041).
// The reason is a fixed Matlao code. The reference is AccessLobby's request ID, for support.
const REASONS = {
  unverified: {
    title: "Verify your email to join Matlao.",
    body: "Your AccessLobby sign-in worked, but its email address isn’t verified yet.",
    steps: ["Open the email from AccessLobby and follow its link. Check your spam folder too.", "Then sign in to Matlao again."],
  },
  suspended: {
    title: "Your AccessLobby account is not active.",
    body: "AccessLobby has suspended this account, so it can’t be used to sign in to Matlao.",
    steps: ["Contact AccessLobby to ask why or to appeal. Matlao can’t change this."],
  },
  signup_closed: {
    title: "Matlao is not taking new members right now.",
    body: "Your AccessLobby account is fine. Joining Matlao is closed for the moment.",
    steps: ["You can still look around as a guest, and join when it opens again."],
  },
  no_access: {
    title: "You don’t have access to Matlao yet.",
    body: "Your AccessLobby sign-in worked, but this account has not been given access to Matlao.",
    steps: ["Contact Matlao support to ask for access."],
  },
  session_ended: {
    title: "Your sign-in ended.",
    body: "AccessLobby ended this sign-in before Matlao could open. Nothing was changed on your account.",
    steps: ["Sign in again with your password."],
  },
  refused: {
    title: "We couldn’t sign you in to Matlao.",
    body: "Something unexpected stopped this sign-in. It doesn’t mean you’ve lost access.",
    steps: ["Sign in again.", "If it happens again, contact Matlao support."],
  },
  unavailable: {
    title: "Sign-in is briefly unavailable.",
    body: "We couldn’t reach AccessLobby to finish signing you in. Nothing was changed on your account.",
    steps: ["Wait a minute, then sign in again."],
  },
  expired: {
    title: "This sign-in expired.",
    body: "The sign-in took too long, was already used, or was started in another browser or tab.",
    steps: ["Start again from this browser."],
  },
} as const;

export default function SignInProblem() {
  const params = useSearchParams();
  const code = params.get("reason");
  // Older links used not_admitted for every refusal.
  const key = (code === "not_admitted" ? "refused" : code && Object.hasOwn(REASONS, code) ? code : "expired") as keyof typeof REASONS;
  const reason = REASONS[key];
  const given = params.get("ref");
  const reference = given && /^[A-Za-z0-9_-]{1,80}$/.test(given) ? given : null;
  const links = useResource<{ verifyEmailUrl: string | null }>(key === "unverified" ? "/api/account/links" : null);
  const again = key === "session_ended" ? passwordCheckPath("/") : "/api/auth/login?returnTo=%2F";
  return <section className="ct-empty ct-session-recovery">
    <span className="ct-eyebrow">Signing in</span>
    <h1>{reason.title}</h1>
    <p>{reason.body}</p>
    {reason.steps.length === 1 ? <p>{reason.steps[0]}</p> : <ol>{reason.steps.map(step => <li key={step}>{step}</li>)}</ol>}
    {reference && <p className="ct-problem-reference">Reference: <code>{reference}</code></p>}
    <div className="ct-actions">
      {links.data?.verifyEmailUrl && <a className="ct-button" href={links.data.verifyEmailUrl} target="_blank" rel="noopener noreferrer">Verify your email<span className="sf-sr"> (opens AccessLobby)</span></a>}
      {key !== "suspended" && key !== "signup_closed" && <a className={links.data?.verifyEmailUrl ? "ct-button ct-button-soft" : "ct-button"} href={again}>Sign in again</a>}
      <Link className="ct-button ct-button-soft" href="/">Browse as a guest</Link>
    </div>
    {/* For a remembered AccessLobby sign-in that belongs to someone else on this device. */}
    {key !== "session_ended" && <p><a className="ct-text-link ct-tap-link" href={passwordCheckPath("/")}>Sign in with a different account</a></p>}
    <Link className="ct-text-link ct-tap-link" href="/help/">Get help</Link>
  </section>;
}
