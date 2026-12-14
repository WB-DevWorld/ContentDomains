"use client";
import Link from "next/link";
import { AccountRequired, useSession } from "./session";

// One place for Matlao staff and admin tools (M-025). Each link appears only for the
// roles that can use it; the server checks the role again on every request.
export default function AdminHome() {
  return <AccountRequired><Home /></AccountRequired>;
}

function Home() {
  const { session } = useSession();
  const caps = session?.capabilities;
  const links = [
    caps?.platformSettings && { href: "/admin/users/", title: "Users", text: "Every account, who signs in to it, its plan and staff roles. Ask for a plan change, rename an account or clear a handle." },
    (caps?.platformSettings || (caps?.accountManagement && !session?.account.managed)) && { href: "/admin/requests/", title: "Requests", text: "Plan changes, curated accounts, renames and cleared handles waiting for an admin." },
    caps?.platformSettings && { href: "/admin/revenue/", title: "Revenue", text: "Verified plan and shop payments by day and currency, the shop funnel and FLAIROC outbound clicks." },
    caps?.platformSettings && { href: "/admin/settings/ai/", title: "AI features and costs", text: "Turn each AI feature on or off, set a monthly budget, and check or update prices." },
    caps?.platformSettings && { href: "/admin/settings/articles/", title: "Automatic articles", text: "AI writers and models, prices and costs, worker and queue health." },
    (caps?.editorialReview || caps?.accountManagement) && { href: "/admin/articles/", title: "Articles", text: "Live posts with no article, or one the AI writer did not write. Generate them one by one or in bulk." },
    caps?.editorialReview && { href: "/admin/research/", title: "Keywords and rankings", text: "Import keyword data from search trends and DataForSEO, see AI writer keywords, and prepare sourced hairstyle rankings." },
    caps?.editorialReview && { href: "/review-queue/", title: "Editorial review", text: "Posts waiting for review, live posts that need an article, reports and place requests." },
    caps?.editorialReview && { href: "/moderation/", title: "Moderation", text: "Flagged and hidden posts, products, services, comments, profiles and reported messages." },
    (caps?.accountManagement || caps?.platformSettings) && !session?.account.managed && { href: "/curated-accounts/", title: "Curated accounts", text: "Create curated accounts, change their plan and switch in. Account managers’ changes wait for an admin." },
  ].filter(Boolean) as { href: string; title: string; text: string }[];
  if (!links.length) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  return <div className="ct-page ct-narrow">
    <header className="ct-heading"><div><span className="ct-eyebrow">Matlao staff</span><h1>Admin</h1><p>Tools and settings for running Matlao. What you see depends on your staff role.</p></div></header>
    <div className="ct-profile-links">{links.map(link => <Link key={link.href} href={link.href}><strong>{link.title}</strong><span>{link.text}</span></Link>)}</div>
  </div>;
}
