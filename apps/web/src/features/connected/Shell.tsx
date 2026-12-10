"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Icon, { BrandMark, type IconName } from "@/components/Icon";
import { useLowData } from "@/components/Media";
import { api, errorText } from "./api";
import { safeReturnTo, signInPath } from "./mode";
import { useSession } from "./session";
import "./v10-shell.css";
import "./connected.css";

const destinations = [
  { href: "/", label: "Feed", icon: "home" },
  { href: "/explore/", label: "Explore", icon: "discover" },
  { href: "/studio/", label: "Create", icon: "plus" },
  { href: "/activity/", label: "Activity", icon: "activity" },
  { href: "/me/", label: "Profile", icon: "user" },
] as const;

const extraDestinations = [
  { href: "/saved/", label: "Saved", icon: "saved" },
  { href: "/community/", label: "Community", icon: "makers" },
  { href: "/shop/", label: "Shop", icon: "bag" },
] as const;

type Destination = (typeof destinations)[number] | (typeof extraDestinations)[number];

function HomeGlyph({ active }: { active: boolean }) {
  return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round"><path d="M3.2 10.5 12 3.3l8.8 7.2v9.2c0 .7-.6 1.3-1.3 1.3h-4.8v-6.4H9.3V21H4.5c-.7 0-1.3-.6-1.3-1.3z" /></svg>;
}

function NavItem({ item, active }: { item: Destination; active: boolean }) {
  return <Link href={item.href} title={item.label} className={"mn-nav-item" + (active ? " current" : "") + (item.icon === "plus" ? " compose" : "")} aria-current={active ? "page" : undefined}>
    <span className="mn-nav-glyph">{item.icon === "home" ? <HomeGlyph active={active} /> : <Icon name={item.icon as IconName} size={23} />}</span>
    <span>{item.label}</span>
  </Link>;
}

function GuestLinks({ here }: { here: string }) {
  function preserveCurrentRoute(event: MouseEvent<HTMLAnchorElement>, signup = false) {
    const current = safeReturnTo(location.pathname + location.search + location.hash);
    event.currentTarget.href = signup ? "/api/auth/signup?returnTo=" + encodeURIComponent(current) : signInPath(current);
  }
  return <>
    <a href={signInPath(here)} onClick={preserveCurrentRoute} onAuxClick={preserveCurrentRoute}><Icon name="user" size={19} />Sign in</a>
    <a href={"/api/auth/signup?returnTo=" + encodeURIComponent(safeReturnTo(here))} onClick={event => preserveCurrentRoute(event, true)} onAuxClick={event => preserveCurrentRoute(event, true)}><Icon name="plus" size={19} />Create an account</a>
  </>;
}

function GuestRouteLinks({ pathname }: { pathname: string }) {
  const search = useSearchParams();
  const [hash, setHash] = useState("");
  useEffect(() => {
    const sync = () => setHash(location.hash);
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => { window.removeEventListener("hashchange", sync); window.removeEventListener("popstate", sync); };
  }, [pathname, search]);
  const query = search.toString();
  return <GuestLinks here={pathname + (query ? "?" + query : "") + hash} />;
}

export default function ConnectedShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { session, status, reauthenticating, reauthenticate } = useSession();
  const lowData = useLowData();
  const recovering = status === "expired" || status === "error" || reauthenticating;
  const desktopItems = [destinations[0], destinations[1], extraDestinations[0], extraDestinations[1]];
  const accountMenu = useRef<HTMLDetailsElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const [mobileSearch, setMobileSearch] = useState(false);
  const [query, setQuery] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutIssue, setSignOutIssue] = useState("");
  function isActive(item: Destination) {
    const path = pathname.replace(/\/$/, "");
    if (item.href === "/") return path === "" || path.startsWith("/post");
    if (item.href === "/explore/") return /^\/(?:explore|domains|collection|collections|profile)(?:\/|$)/.test(path);
    return path === item.href.slice(0, -1);
  }
  useEffect(() => {
    function closeOutside(event: Event) {
      const menu = accountMenu.current;
      if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
    }
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape" && accountMenu.current?.open) {
        accountMenu.current.open = false;
        accountMenu.current.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", dismiss);
    };
  }, []);
  useEffect(() => {
    function sync() {
      if (accountMenu.current) accountMenu.current.open = false;
      setQuery(location.pathname.replace(/\/$/, "") === "/explore" ? (new URL(location.href).searchParams.get("q") ?? "") : "");
      setMobileSearch(false);
    }
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [pathname]);
  useEffect(() => { if (mobileSearch) search.current?.focus(); }, [mobileSearch]);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key === "Escape" && mobileSearch) { setMobileSearch(false); searchToggle.current?.focus(); return; }
      if (event.key !== "/" || event.altKey || event.ctrlKey || event.metaKey || document.querySelector("dialog[open]")) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable=true]")) return;
      event.preventDefault();
      const field = document.querySelector<HTMLInputElement>("#matlao-explore-search, #sf-search");
      if (field?.offsetParent) field.focus();
      else if (search.current?.offsetParent) search.current.focus();
      else setMobileSearch(true);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [mobileSearch]);
  async function signOut() {
    if (!session || signingOut) return;
    setSigningOut(true); setSignOutIssue("");
    try { await api("/api/auth/logout", { method: "POST", csrfToken: session.csrfToken }); location.replace("/"); }
    catch (error) { setSignOutIssue(errorText(error)); setSigningOut(false); }
  }
  const kind = session?.account.kind.toLowerCase() === "organization" ? "Organization" : "Personal";
  const account = recovering
    ? <button type="button" className="mn-continue" onClick={reauthenticate} aria-label="Continue session"><span className="mn-avatar"><Icon name="user" size={21} /></span><span className="mn-actor-label">Continue session</span></button>
    : <details ref={accountMenu} className="mn-context">
      <summary aria-label={session ? "Account menu, " + session.account.displayName + ", " + kind : status === "loading" ? "Account menu" : "Account menu, browsing as guest"}>
        <span className="mn-avatar">{session ? <span className="ac-monogram">{initials(session.account.displayName)}</span> : <Icon name="user" size={21} />}</span>
        <span className="mn-actor-label">{session ? session.account.displayName : status === "loading" ? "Account" : "Guest"}</span>
        <Icon name="down" size={17} />
      </summary>
      <div className="mn-context-panel" onClick={event => { if ((event.target as Element).closest("a, button") && accountMenu.current) accountMenu.current.open = false; }}>
        <div className="mn-session"><strong>{session ? session.account.displayName : status === "loading" ? "Account" : "Guest"}</strong><small>{session ? kind + " · " + session.account.plan : status === "loading" ? "Opening your account…" : "Browsing as a guest"}</small></div>
        {session ? null : status !== "loading" && <Suspense fallback={<GuestLinks here={pathname} />}><GuestRouteLinks pathname={pathname} /></Suspense>}
        <Link href="/me/"><Icon name="user" size={19} />Profile</Link>
        <Link href="/library/"><Icon name="collection" size={19} />Media library</Link>
        <Link href="/shop/"><Icon name="bag" size={19} />Shop</Link>
        <Link href="/community/"><Icon name="makers" size={19} />Community</Link>
        <Link href="/domains/"><Icon name="grid" size={19} />Fields of inspiration</Link>
        <button type="button" role="switch" aria-checked={lowData.enabled} aria-label="Data saver" onClick={event => { event.preventDefault(); event.stopPropagation(); lowData.change(!lowData.enabled); }}>
          <Icon name="leaf" size={20} />Data saver<i aria-hidden="true" />
        </button>
        {session && <button type="button" onClick={() => void signOut()} disabled={signingOut}>{signingOut ? "Signing out…" : "Sign out"}</button>}
        {signOutIssue && <small role="alert">{signOutIssue}</small>}
        <small>Data saver is kept on this device. Smaller images are not available yet.</small>
      </div>
    </details>;
  return <div className="mn-social-shell ct-shell" data-feed={pathname === "/"}>
    <a className="skip-link" href="#content">Skip to content</a>
    <header className="mn-masthead"><div className="mn-mast-inner" data-search={mobileSearch}>
      <Link href="/" className="mn-brand" aria-label="Matlao home"><BrandMark /><span>Matlao</span></Link>
      <nav className="mn-desktop-nav" aria-label="Main navigation">{desktopItems.map(item => <NavItem key={item.href} item={item} active={isActive(item)} />)}</nav>
      <form className="mn-search" id="mn-site-search" role="search" action="/explore/" method="get">
        <button aria-label="Submit search" type="submit"><Icon name="search" size={18} /></button>
        <input name="q" type="search" ref={search} aria-label="Search posts and creators" placeholder="Search posts and people" value={query} onChange={event => setQuery(event.target.value)} />
        <kbd aria-hidden="true">/</kbd>
        <button className="mn-dismiss" type="button" aria-label="Dismiss search" onClick={() => { setMobileSearch(false); searchToggle.current?.focus(); }}><Icon name="x" size={18} /></button>
      </form>
      <div className="mn-mast-actions">
        <button className="mn-mobile-search" aria-expanded={mobileSearch} aria-controls="mn-site-search" aria-label={mobileSearch ? "Close search" : "Search"} ref={searchToggle} type="button" onClick={() => setMobileSearch(!mobileSearch)}><Icon name={mobileSearch ? "x" : "search"} size={23} /></button>
        <Link href="/saved/" className="mn-tool mn-saved" aria-label="Saved posts" title="Saved posts"><Icon name="saved" size={21} /></Link>
        <Link className="mn-tool mn-bell" href="/activity/" title="Activity" aria-label="Activity" aria-current={isActive(destinations[3]) ? "page" : undefined}><Icon name="activity" size={22} /></Link>
        <Link className="mn-post-link" href="/studio/" aria-label="Create a post" aria-current={pathname.startsWith("/studio") ? "page" : undefined}><Icon name="plus" size={20} /><span>Create</span></Link>
        {account}
      </div>
    </div></header>
    <main className="mn-main" id="content" tabIndex={-1}>{children}</main>
    <nav className="mn-mobile-nav" aria-label="Mobile navigation">{destinations.map(item => <NavItem key={item.href} item={item} active={isActive(item)} />)}</nav>
  </div>;
}

export function initials(name: string) { return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] ?? "").join("").toUpperCase() || "M"; }
export function Loading({ text = "Loading…" }: { text?: string }) { return <p className="ct-loading" role="status"><span className="ct-loader" aria-hidden="true" />{text}</p>; }
export function Problem({ message, retry }: { message: string; retry?: () => void }) { return <div className="ct-problem" role="alert"><p>{message}</p>{retry && <button className="ct-button ct-button-soft" onClick={retry}>Try again</button>}</div>; }
export function Empty({ title, children }: { title: string; children: ReactNode }) { return <div className="ct-empty ct-empty-card"><BrandMark /><h2>{title}</h2>{children}</div>; }
