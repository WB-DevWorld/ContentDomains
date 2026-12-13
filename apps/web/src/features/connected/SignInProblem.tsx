"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { passwordCheckPath } from "./mode";

// Shown when AccessLobby returns someone to Matlao but the sign-in cannot finish (M-041).
// The reason is one of three fixed codes; nothing from the provider is shown.
const REASONS = {
  not_admitted: {
    title: "We couldn’t sign you in to Matlao.",
    body: "Your AccessLobby sign-in worked, but Matlao can’t accept this account yet. The most common reason is that its email address isn’t verified.",
    steps: ["Open the verification email from AccessLobby and follow its link. Check your spam folder too.", "Then sign in to Matlao again.", "If you’ve already verified your email, contact Matlao support."],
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
  const code = useSearchParams().get("reason");
  const reason = REASONS[(code && code in REASONS ? code : "expired") as keyof typeof REASONS];
  return <section className="ct-empty ct-session-recovery">
    <span className="ct-eyebrow">Signing in</span>
    <h1>{reason.title}</h1>
    <p>{reason.body}</p>
    <ol>{reason.steps.map(step => <li key={step}>{step}</li>)}</ol>
    <div className="ct-actions">
      <a className="ct-button" href="/api/auth/login?returnTo=%2F">Sign in again</a>
      <Link className="ct-button ct-button-soft" href="/">Browse as a guest</Link>
    </div>
    {/* For a remembered AccessLobby sign-in that belongs to someone else on this device. */}
    <p><a className="ct-text-link" href={passwordCheckPath("/")}>Sign in with your password instead</a></p>
    <Link className="ct-text-link" href="/help/">Get help</Link>
  </section>;
}
