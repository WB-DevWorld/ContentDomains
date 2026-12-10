"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import Icon, { BrandMark, type IconName } from "@/components/Icon";
import { signInPath } from "./mode";
import { useSession } from "./session";
import "./v8-shell.css";
import "./connected.css";

const links: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Feed", icon: "discover" },
  { href: "/library/", label: "Library", icon: "collection" },
  { href: "/studio/", label: "Create", icon: "plus" },
  { href: "/activity/", label: "Activity", icon: "activity" },
  { href: "/me/", label: "Profile", icon: "user" },
];

function HomeGlyph({ active }: { active: boolean }) {
  return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round"><path d="M3.2 10.5 12 3.3l8.8 7.2v9.2c0 .7-.6 1.3-1.3 1.3h-4.8v-6.4H9.3V21H4.5c-.7 0-1.3-.6-1.3-1.3z" /></svg>;
}

export default function ConnectedShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { session, status, reauthenticating, reauthenticate } = useSession();
  const recovering = status === "expired" || status === "error" || reauthenticating;
  const current = (href: string) => pathname.replace(/\/$/, "") === href.replace(/\/$/, "") || (href === "/" && pathname.startsWith("/post"));
  const item = (link: typeof links[number]) => <Link key={link.href} href={link.href} className={"mn-nav-item" + (current(link.href) ? " current" : "") + (link.href === "/studio/" ? " compose" : "")} aria-current={current(link.href) ? "page" : undefined}><span className="mn-nav-glyph">{link.href === "/" ? <HomeGlyph active={current(link.href)} /> : <Icon name={link.icon} size={23} />}</span><span>{link.label}</span></Link>;
  const desktop = links.filter(link => link.href !== "/studio/");
  const account = session
    ? <Link href="/me/" className="mn-account" aria-label={"Your profile, " + session.account.displayName} aria-current={current("/me/") ? "page" : undefined}><span className="mn-avatar"><span className="ac-monogram">{initials(session.account.displayName)}</span></span><span><strong>{session.account.displayName}</strong><small>Personal account</small></span></Link>
    : recovering
      ? <button type="button" onClick={reauthenticate} className="mn-account" aria-label="Continue session"><span className="mn-avatar"><Icon name="user" size={21} /></span><span><strong>Continue session</strong><small>Keep your work here</small></span></button>
      : <a href={signInPath(pathname)} className="mn-account" aria-label="Sign in"><span className="mn-avatar"><Icon name="user" size={21} /></span><span><strong>Sign in</strong><small>Use your account</small></span></a>;
  const mobileAccount = session
    ? <Link href="/me/" className="mn-profile-link" aria-label={"Your profile, " + session.account.displayName}><span className="mn-avatar"><span className="ac-monogram">{initials(session.account.displayName)}</span></span></Link>
    : recovering
      ? <button type="button" onClick={reauthenticate} className="mn-profile-link" aria-label="Continue session"><span className="mn-avatar"><Icon name="user" size={21} /></span></button>
      : <a href={signInPath(pathname)} className="mn-profile-link" aria-label="Sign in"><span className="mn-avatar"><Icon name="user" size={21} /></span></a>;
  return <div className="mn-social-shell ct-shell">
    <a className="skip-link" href="#content">Skip to content</a>
    <header className="mn-masthead"><div className="mn-mast-inner">
      <Link href="/" className="mn-brand" aria-label="Matlao home"><BrandMark /><span>Matlao</span></Link>
      <nav className="mn-desktop-nav" aria-label="Main navigation">
        {desktop.map(item)}
        <Link href="/studio/" className={"mn-post-link" + (current("/studio/") ? " current" : "")} aria-current={current("/studio/") ? "page" : undefined}><Icon name="plus" size={23} /><span>Create post</span></Link>
      </nav>
      <div className="mn-utilities">{account}</div>
      <div className="mn-mast-actions">{mobileAccount}</div>
    </div></header>
    <main className="mn-main" id="content" tabIndex={-1}>{children}</main>
    <nav className="mn-mobile-nav" aria-label="Mobile navigation">{links.map(item)}</nav>
  </div>;
}

export function initials(name: string) { return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] ?? "").join("").toUpperCase() || "M"; }
export function Loading({ text = "Loading…" }: { text?: string }) { return <p className="ct-loading" role="status"><span className="ct-loader" aria-hidden="true" />{text}</p>; }
export function Problem({ message, retry }: { message: string; retry?: () => void }) { return <div className="ct-problem" role="alert"><p>{message}</p>{retry && <button className="ct-button ct-button-soft" onClick={retry}>Try again</button>}</div>; }
export function Empty({ title, children }: { title: string; children: ReactNode }) { return <div className="ct-empty ct-empty-card"><BrandMark /><h2>{title}</h2>{children}</div>; }
