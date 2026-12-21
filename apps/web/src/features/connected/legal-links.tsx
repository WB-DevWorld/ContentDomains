import Link from "next/link";
import type { LegalKey } from "./legal-sources";

// Links to help and the policies (M-069). Kept apart from Legal.tsx so the shell and the
// sign-up prompts do not carry the full text of every policy in their scripts.
export const LEGAL_PAGES: { key: LegalKey; href: string; label: string }[] = [
  { key: "help", href: "/help/", label: "Help and contact" },
  { key: "rules", href: "/rules/", label: "Community rules" },
  { key: "terms", href: "/terms/", label: "Terms of service" },
  { key: "privacy", href: "/privacy/", label: "Privacy notice" },
];

/** Help, rules, terms and privacy, for the foot of pages and the account page. */
export function LegalLinks({ current }: { current?: LegalKey }) {
  return <nav className="ct-legal-links" aria-label="Help and policies">
    {LEGAL_PAGES.map(page => <Link key={page.key} href={page.href} aria-current={page.key === current ? "page" : undefined}>{page.label}</Link>)}
    <Link href="/help/rankings/">How Rankings work</Link>
  </nav>;
}

/** Shown next to every "Create an account" button. */
export function SignupConsent() {
  return <p className="ct-legal-consent">By creating an account you agree to the <Link href="/terms/">Terms</Link> and <Link href="/privacy/">Privacy notice</Link>.</p>;
}

