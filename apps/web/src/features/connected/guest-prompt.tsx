import { SignupConsent } from "./legal-links";
import { signInPath, signupPath } from "./mode";

/**
 * What a visitor reads on a page that needs an account (M-153): what this page is for, in one
 * sentence. Staff pages offer sign-in only, because creating an account would not open them.
 */
type Prompt = { title: string; text: string; staff?: true };
const STAFF: Prompt = { title: "For Matlao staff", text: "Sign in with your staff account to open this page.", staff: true };
const DEFAULT: Prompt = { title: "Your Matlao", text: "Sign in to open this page." };
const PROMPTS: [prefix: string, prompt: Prompt][] = [
  ["/admin", STAFF], ["/settings/articles", STAFF], ["/moderation", STAFF], ["/review-queue", STAFF], ["/curated-accounts", STAFF],
  ["/activity", { title: "Your activity", text: "Sign in to see likes, comments, new followers and news about your posts and orders." }],
  ["/bookings", { title: "Your bookings", text: "Sign in to see appointments you made, and the ones clients made with you." }],
  ["/insights", { title: "Your insights", text: "Sign in to see how your posts are doing." }],
  ["/intelligence/report", { title: "Data & Intelligence report", text: "Sign in with an account that has a Data & Intelligence plan." }],
  ["/intelligence/invoice", { title: "Your invoice", text: "Sign in with the account that bought the plan." }],
  ["/library", { title: "Your media library", text: "Sign in to see the photos, clips and voice notes you have added." }],
  ["/listings", { title: "Your products and services", text: "Sign in to show what you sell or offer, and get enquiries." }],
  ["/offerings", { title: "Your products and services", text: "Sign in to show what you sell or offer, and get enquiries." }],
  ["/plans", { title: "Matlao plans", text: "Sign in to compare plans, or to change or renew yours." }],
  ["/promote/results", { title: "Your promoted posts", text: "Sign in to see how they are doing." }],
  ["/promote/several", { title: "Promote several posts", text: "Sign in to choose the posts, then pay for them together." }],
  ["/promote/sponsor", { title: "Sponsor a page", text: "Sign in to put your name at the top of a page people visit." }],
  ["/shop/pay", { title: "Pay for your order", text: "Sign in with the account that placed the order." }],
  ["/studio", { title: "Create a post", text: "Sign in to share a look and the story behind it." }],
  ["/wallet", { title: "Your wallet", text: "Sign in to see your balance, top-ups and payments." }],
];

export function guestPrompt(pathname: string): Prompt {
  return PROMPTS.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix + "/"))?.[1] ?? DEFAULT;
}

/** Sign in, Create an account and the terms that go with it: the same pair wherever an account is needed. */
export function GuestActions({ to, signInLabel = "Sign in", create = true }: { to: string; signInLabel?: string; create?: boolean }) {
  return <>
    <div className="ct-actions ct-guest-actions">
      <a className="ct-button" href={signInPath(to)}>{signInLabel}</a>
      {create && <a className="ct-button ct-button-soft" href={signupPath(to)}>Create an account</a>}
    </div>
    {create && <SignupConsent />}
  </>;
}

/**
 * The line for a visitor beside a "Sign in to …" button that sits inside a page: one per comment box
 * or list, never one per item, because it carries the terms.
 */
export function GuestCreate({ to }: { to: string }) {
  return <div className="ct-guest-create">
    <p>New to Matlao? <a className="ct-text-link" href={signupPath(to)}>Create an account</a></p>
    <SignupConsent />
  </div>;
}
