"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import Icon, { BrandMark, type IconName } from "@/components/Icon";
import { useSession } from "./session";
import "@/components/shell-social.css";
import "./connected.css";

const links: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Feed", icon: "discover" },
  { href: "/library/", label: "Library", icon: "collection" },
  { href: "/studio/", label: "Create", icon: "plus" },
  { href: "/activity/", label: "Activity", icon: "activity" },
  { href: "/me/", label: "Profile", icon: "user" },
];

export default function ConnectedShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { session } = useSession();
  const current = (href: string) => pathname.replace(/\/$/, "") === href.replace(/\/$/, "");
  const item = (link: typeof links[number]) => <Link key={link.href} href={link.href} className={"mn-nav-item" + (current(link.href) ? " current" : "") + (link.href === "/studio/" ? " compose" : "")} aria-current={current(link.href) ? "page" : undefined}><span className="mn-nav-glyph"><Icon name={link.icon} size={21} /></span><span>{link.label}</span></Link>;
  return <div className="mn-social-shell ct-shell">
    <a className="skip-link" href="#content">Skip to content</a>
    <header className="mn-masthead"><div className="mn-mast-inner">
      <Link href="/" className="mn-brand" aria-label="Matlao home"><BrandMark /><span>Matlao</span></Link>
      <nav className="mn-desktop-nav" aria-label="Main navigation">{links.filter(link => ["/", "/library/", "/activity/"].includes(link.href)).map(item)}</nav>
      <div className="mn-mast-actions"><Link href="/studio/" className="mn-post-link"><Icon name="plus" size={19} />Create post</Link><Link href={session ? "/me/" : "/account/"} className="mn-profile-link" aria-label={session ? "Your profile, " + session.account.displayName : "Sign in"}>{session ? <span>{initials(session.account.displayName)}</span> : <Icon name="user" size={20} />}</Link></div>
    </div></header>
    <main className="mn-main" id="content" tabIndex={-1}>{children}</main>
    <nav className="mn-mobile-nav" aria-label="Mobile navigation">{links.map(item)}</nav>
  </div>;
}

export function initials(name: string) { return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] ?? "").join("").toUpperCase() || "M"; }
export function Loading({ text = "Loading…" }: { text?: string }) { return <p className="ct-loading" role="status"><span className="ct-loader" aria-hidden="true" />{text}</p>; }
export function Problem({ message, retry }: { message: string; retry?: () => void }) { return <div className="ct-problem" role="alert"><p>{message}</p>{retry && <button className="ct-button ct-button-soft" onClick={retry}>Try again</button>}</div>; }
export function Empty({ title, children }: { title: string; children: ReactNode }) { return <div className="ct-empty ct-empty-card"><BrandMark /><h2>{title}</h2>{children}</div>; }
