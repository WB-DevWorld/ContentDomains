"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { startErrorReports } from "../analytics/error-reports";
import Icon, { BrandMark, type IconName } from "@/components/Icon";
import { errorText, splitReference } from "./api";
import { signOut, type SignOutScope } from "./signout";
import { headerReturn, signInPath, signupPath } from "./mode";
import { useRouteReturn } from "./route-return";
import { IdentityCheck } from "./IdentityCheck";
import { PasswordCheckNotice, SignInExpiredNotice, useSession } from "./session";
import { PendingActionPrompt } from "./pending-action";
import "./v10-shell.css";
import "./connected.css";
import "./admin.css";
import { AdminFrame, isAdminPath } from "./AdminNav";
import { canSeeAdmin } from "./admin-sections";
import NotFound from "@/app/not-found";
import { isShopPath } from "./shop-shown";
import { useShopShown } from "./use-shop-shown";
import { menuGroups, sheetGroups, type MenuGroup, type MenuViewer } from "./menu-groups";
import { CuratedSessionBanner } from "./Curated";
import { setDataSaver, useDataSaver } from "./data-saver";
import { OrganizationSessionBanner } from "./OrganizationBanner";
import { TwoStepReminder } from "./TwoStepReminder";
import InstallOffer, { InstallMenuItem } from "./InstallOffer";
import { SignupConsent } from "./legal-links";
import { InviteHeaderButton, InviteMenuItem } from "./InviteFriends";
import { rememberSource } from "./referral";
import { isPlanLimit } from "./plan-hint";
import { useMediaFallback } from "./media-fallback";
import { startFocusKeeper } from "./focus-keeper";
import { startHashArrival } from "./hash-arrival";
import { backFromOrganization } from "./organization-trip";

const destinations = [
  { href: "/", label: "Feed", icon: "home" },
  { href: "/explore/", label: "Explore", icon: "discover" },
  { href: "/studio/", label: "Create", icon: "plus" },
  { href: "/activity/", label: "Activity", icon: "activity" },
  { href: "/me/", label: "Profile", icon: "user" },
] as const;

const extraDestinations = [
  { href: "/rankings/", label: "Rankings", icon: "rankings" },
  { href: "/saved/", label: "Saved", icon: "saved" },
  { href: "/people/", label: "People", icon: "makers" },
  { href: "/shop/", label: "Shop", icon: "bag" },
] as const;

const SEARCH_HINT = "Search posts and people";

type Destination = (typeof destinations)[number] | (typeof extraDestinations)[number];

function HomeGlyph({ active }: { active: boolean }) {
  return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round"><path d="M3.2 10.5 12 3.3l8.8 7.2v9.2c0 .7-.6 1.3-1.3 1.3h-4.8v-6.4H9.3V21H4.5c-.7 0-1.3-.6-1.3-1.3z" /></svg>;
}

function NavItem({ item, active }: { item: Destination; active: boolean }) {
  return <Link href={item.href} title={item.label} className={"mn-nav-item" + (active ? " current" : "") + (item.icon === "plus" ? " compose" : "") + (item.href === "/shop/" ? " mn-shop-item" : "")} aria-current={active ? "page" : undefined}>
    <span className="mn-nav-glyph">{item.icon === "home" ? <HomeGlyph active={active} /> : <Icon name={item.icon as IconName} size={23} />}</span>
    <span>{item.label}</span>
  </Link>;
}

/** One group of the menu, drawn the same way in the account menu and the phone's More sheet. */
function MenuSections({ groups, pathname, prefix }: { groups: MenuGroup[]; pathname: string; prefix: string }) {
  return <>{groups.map(group => <div className="mn-group" key={group.id} role="group" aria-labelledby={prefix + group.id}>
    <span className="mn-group-title" id={prefix + group.id}>{group.title}</span>
    <div className="mn-group-links">{group.links.map(link => <Link key={link.href} href={link.href} aria-current={pathname.replace(/\/?$/, "/") === link.href ? "page" : undefined}><Icon name={link.icon} size={19} />{link.label}</Link>)}</div>
  </div>)}</>;
}

/** Phone navigation (M-093): the main destinations scroll sideways under a More button that stays put
 *  and opens every other destination in place above the bar. */
function BottomBar({ items, isActive, pathname, viewer, staff, shop }: { shop: boolean; items: Destination[]; isActive: (item: Destination) => boolean; pathname: string; viewer: MenuViewer; staff: boolean }) {
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  // Closes on the way to another page only: when the page starts, More may just have been pressed.
  const shownOn = useRef(pathname);
  useEffect(() => { if (shownOn.current !== pathname) { shownOn.current = pathname; setOpen(false); } }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => { if (bar.current && !bar.current.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); more.current?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  // Keep the current destination in view when it is one that scrolls in.
  useEffect(() => { bar.current?.querySelector<HTMLElement>(".ct-bottom-scroll .current")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [pathname]);
  return <nav ref={bar} className="mn-mobile-nav ct-bottom-bar" aria-label="Mobile navigation">
    <div className="ct-bottom-scroll">{items.map(item => <NavItem key={item.href} item={item} active={isActive(item)} />)}</div>
    <button ref={more} type="button" className={"mn-nav-item ct-bottom-more" + (open ? " current" : "")} aria-expanded={open} aria-controls="ct-bottom-sheet" onClick={() => setOpen(value => !value)}>
      <span className="mn-nav-glyph"><Icon name={open ? "x" : "menu"} size={23} /></span><span>More</span>
    </button>
    {open && <div id="ct-bottom-sheet" className="ct-bottom-sheet">
      <MenuSections groups={sheetGroups(viewer, items.map(item => item.href), shop)} pathname={pathname} prefix="ct-more-" />
      <div className="mn-group"><div className="mn-group-links">
        {viewer && <Link href="/account/" aria-current={pathname.startsWith("/account") ? "page" : undefined}><Icon name="filter" size={19} />Account and settings</Link>}
        {staff && <Link href="/admin/" aria-current={isAdminPath(pathname) ? "page" : undefined}><Icon name="info" size={19} />Admin</Link>}
        <InstallMenuItem hint={false} onPress={() => { more.current?.focus(); setOpen(false); }} />
        <Link href="/help/" aria-current={pathname.startsWith("/help") ? "page" : undefined}><Icon name="info" size={19} />Help and contact</Link>
      </div></div>
    </div>}
  </nav>;
}

function GuestLinks({ destination }: { destination: string }) {
  return <>
    <a href={signInPath(destination)}><Icon name="user" size={19} />Sign in</a>
    <a href={signupPath(destination)}><Icon name="plus" size={19} />Create an account</a>
    <SignupConsent />
  </>;
}

/** The visible way in for visitors, next to the account menu on every page (M-153). */
function HeaderSignIn() {
  return <a className="mn-sign-in" href={signInPath(useHeaderReturn())}>Sign in</a>;
}

function useHeaderReturn() {
  const route = useRouteReturn();
  const pathname = usePathname() || "/";
  const search = useSearchParams().toString();
  // Account and settings is never a return address itself, so its own ?next= is read here.
  return headerReturn(pathname.startsWith("/account") ? pathname + (search ? "?" + search : "") : route);
}

function GuestRouteLinks() {
  return <GuestLinks destination={useHeaderReturn()} />;
}

export default function ConnectedShell({ children }: { children: ReactNode }) {
  useMediaFallback();
  // M-126: uncaught browser errors go to the API, which passes them to GlitchTip when set up.
  useEffect(() => { startErrorReports(); }, []);
  // M-213: keyboard and screen reader users keep their place after every press.
  useEffect(() => startFocusKeeper(), []);
  // M-241: AccessLobby brings people back to the front page; they were in the middle of adding an organisation.
  useEffect(() => { const on = backFromOrganization(location.pathname); if (on) location.replace(on); }, []);
  // M-222: a link to a part of a page ends at that part, also when it loads late.
  useEffect(() => startHashArrival(), []);
  // Enlarged letters may put the top bar on two rows; the style sheet then lets it scroll away (M-213).
  // Only then: at normal size a member's full bar is squeezed onto one row on purpose.
  const mast = useRef<HTMLDivElement>(null);
  const [mastText, setMastText] = useState<"large" | "wrapped">();
  useEffect(() => {
    const inner = mast.current;
    if (!inner || typeof ResizeObserver === "undefined") return;
    const first = inner.firstElementChild as HTMLElement, last = inner.lastElementChild as HTMLElement;
    const watch = new ResizeObserver(() => {
      const large = parseFloat(getComputedStyle(document.documentElement).fontSize) > 16.5;
      setMastText(!large ? undefined : last.offsetTop >= first.offsetTop + first.offsetHeight ? "wrapped" : "large");
    });
    watch.observe(inner); watch.observe(first);
    return () => watch.disconnect();
  }, []);
  const search = useRef<HTMLInputElement>(null);
  // The whole hint, or a shorter one where it would be cut off (M-222).
  const [hint, setHint] = useState(SEARCH_HINT);
  useEffect(() => {
    const field = search.current;
    if (!field || typeof ResizeObserver === "undefined") return;
    const pen = document.createElement("canvas").getContext("2d");
    const watch = new ResizeObserver(() => {
      if (!pen || !field.clientWidth) return;
      const style = getComputedStyle(field);
      pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const room = field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setHint(pen.measureText(SEARCH_HINT).width + 2 <= room ? SEARCH_HINT : "Search");
    });
    watch.observe(field);
    return () => watch.disconnect();
  }, []);
  const pathname = usePathname();
  const { session, status, reauthenticating, reauthenticate, refresh } = useSession();
  const recovering = status === "expired" || status === "error" || reauthenticating;
  // M-218: not in the menus where the Shop is hidden. Until the server has said so its place is kept empty (v10-shell.css).
  const shop = useShopShown();
  const withShop = (items: Destination[]) => shop === "off" ? items.filter(item => item.href !== "/shop/") : items;
  // Owner, 13 Dec 19:02: the header's primary navigation is exactly Feed, Explore, Shop, Rankings.
  // Saved stays in the profile links, the account menu and the masthead bookmark on phones.
  const desktopItems = withShop([destinations[0], destinations[1], extraDestinations[3], extraDestinations[0]]);
  // Phones: the first five fit a 390 px screen; the rest scroll in under a fixed More (M-093).
  const mobileItems = withShop([destinations[0], destinations[1], destinations[2], extraDestinations[3], extraDestinations[0], destinations[3], extraDestinations[1], destinations[4]]);
  const accountMenu = useRef<HTMLDetailsElement>(null);
  const dataSaver = useDataSaver();
  const searchToggle = useRef<HTMLButtonElement>(null);
  const [mobileSearch, setMobileSearch] = useState(false);
  const [query, setQuery] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutIssue, setSignOutIssue] = useState("");
  function isActive(item: Destination) {
    const path = pathname.replace(/\/$/, "");
    if (item.href === "/") return path === "" || path.startsWith("/post") || path.startsWith("/looks/");
    if (item.href === "/explore/") return /^\/(?:explore|domains|collection|collections|profile)(?:\/|$)|^\/people\/./.test(path);
    // The bag, orders and product pages are part of the shop (M-144).
    if (item.href === "/shop/") return /^\/shop(?:\/|$)/.test(path);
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
  const syncedOn = useRef(pathname);
  useEffect(() => {
    const addressQuery = () => location.pathname.replace(/\/$/, "") === "/explore" ? (new URL(location.href).searchParams.get("q") ?? "") : "";
    function sync() {
      if (accountMenu.current) accountMenu.current.open = false;
      setQuery(addressQuery());
      setMobileSearch(false);
    }
    // When the page starts, the menu may already be open and words typed: both worked before the scripts came.
    if (syncedOn.current === pathname) setQuery(search.current?.value || addressQuery());
    else { syncedOn.current = pathname; sync(); }
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [pathname]);
  useEffect(() => { if (mobileSearch) search.current?.focus(); }, [mobileSearch]);
  // M-090: remember which member link, invite or campaign brought a visitor, for when they join.
  useEffect(() => { rememberSource(); }, [pathname]);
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
  async function leave(scope: SignOutScope) {
    if (!session || signingOut) return;
    setSigningOut(true); setSignOutIssue("");
    try { const issue = await signOut(scope, session.csrfToken); if (issue) { setSignOutIssue(issue); refresh(); } }
    catch (error) { setSignOutIssue(errorText(error)); setSigningOut(false); }
  }
  const viewer = session ? { plan: session.account.plan, managed: session.account.managed === true, sales: session.capabilities.sales } : null;
  const kind = session?.account.kind.toLowerCase() === "organization" ? "Organization" : "Personal";
  const account = recovering
    ? <button type="button" className="mn-continue" onClick={() => reauthenticate()} aria-label="Continue session"><span className="mn-avatar"><Icon name="user" size={21} /></span><span className="mn-actor-label">Continue session</span></button>
    : <details ref={accountMenu} className="mn-context">
      <summary aria-label={session ? session.account.displayName + ", account menu, " + kind : status === "loading" ? "Account menu" : "Account menu, browsing as guest"}>
        <span className="mn-avatar" aria-hidden="true">{session ? <span className="ac-monogram">{initials(session.account.displayName)}</span> : <Icon name="user" size={21} />}</span>
        <span className="mn-actor-label">{session ? session.account.displayName : status === "loading" ? "Account" : ""}</span>
        <Icon name="down" size={17} />
      </summary>
      {/* experience-ok: closes the menu after a link or button inside it is used; not a control itself. */}
      <div className="mn-context-panel" onClick={event => { if ((event.target as Element).closest("a, button") && accountMenu.current) accountMenu.current.open = false; }}>
        <div className="mn-session"><strong>{session ? session.account.displayName : status === "loading" ? "Account" : "Guest"}</strong><small>{session ? kind + " · " + session.account.plan : status === "loading" ? "Opening your account…" : "Browsing as a guest"}</small></div>
        {session ? null : status !== "loading" && <Suspense fallback={<GuestLinks destination={headerReturn(pathname)} />}><GuestRouteLinks /></Suspense>}
        {status !== "loading" && <MenuSections groups={menuGroups(viewer, shop === "on")} pathname={pathname} prefix="mn-menu-" />}
        <div className="mn-group" role="group" aria-labelledby="mn-menu-settings"><span className="mn-group-title" id="mn-menu-settings">{session ? "Settings and help" : "Help and this device"}</span>
          <div className="mn-group-links">
          {session && <Link href="/account/"><Icon name="filter" size={19} />Account and settings</Link>}
          {session && <InviteMenuItem />}
          {canSeeAdmin(session) && <Link href="/admin/"><Icon name="info" size={19} />Admin</Link>}
          <Link href="/help/"><Icon name="info" size={19} />Help and contact</Link>
          </div>
        </div>
        <button type="button" role="switch" aria-checked={dataSaver} aria-describedby="mn-data-saver-hint" onClick={() => setDataSaver(!dataSaver)}>
          <Icon name="leaf" size={20} />Data saver<i aria-hidden="true" />
        </button>
        <small id="mn-data-saver-hint" className="mn-switch-hint">{dataSaver ? "On: photos load in a smaller size where one is ready, and videos wait until you press play." : "Off: turn on to load smaller photos and save mobile data."}</small>
        <InstallMenuItem />
        <nav className="mn-menu-policies" aria-label="Matlao policies"><Link href="/rules/">Community rules</Link><Link href="/terms/">Terms</Link><Link href="/privacy/">Privacy</Link></nav>
        {session && <div className="mn-sign-out" role="group" aria-label="Sign out">
          <button type="button" onClick={() => void leave("this_app")} disabled={signingOut}><Icon name="signout" size={19} />{signingOut ? "Signing out…" : "Sign out of Matlao"}</button>
          <button type="button" onClick={() => void leave("all_connected_apps")} disabled={signingOut}><Icon name="signout" size={19} />Sign out of all apps</button>
          {signOutIssue && <small role="alert">{signOutIssue}</small>}
        </div>}
      </div>
    </details>;
  return <div className="mn-social-shell ct-shell" data-feed={pathname === "/"} data-admin={isAdminPath(pathname)}>
    <a className="skip-link" href="#content">Skip to content</a>
    <header className="mn-masthead" data-text={mastText}><div className="mn-mast-inner" ref={mast} data-search={mobileSearch}>
      <Link href="/" className="mn-brand" aria-label="Matlao home"><BrandMark /><span>Matlao</span></Link>
      <nav className="mn-desktop-nav" aria-label="Main navigation">{desktopItems.map(item => <NavItem key={item.href} item={item} active={isActive(item)} />)}</nav>
      <form className="mn-search" id="mn-site-search" role="search" action="/explore/" method="get">
        <button aria-label="Submit search" type="submit"><Icon name="search" size={18} /></button>
        <input name="q" type="search" ref={search} aria-label="Search posts and creators" placeholder={hint} value={query} onChange={event => setQuery(event.target.value)} />
        <kbd aria-hidden="true">/</kbd>
        <button className="mn-dismiss" type="button" aria-label="Dismiss search" onClick={() => { setMobileSearch(false); searchToggle.current?.focus(); }}><Icon name="x" size={18} /></button>
      </form>
      <div className="mn-mast-actions" data-guest={status === "guest" || undefined}>
        <button className="mn-mobile-search" aria-expanded={mobileSearch} aria-controls="mn-site-search" aria-label={mobileSearch ? "Close search" : "Search"} ref={searchToggle} type="button" onClick={() => setMobileSearch(!mobileSearch)}><Icon name={mobileSearch ? "x" : "search"} size={23} /></button>
        <Link href="/saved/" className="mn-tool mn-saved" aria-label="Saved posts" title="Saved posts"><Icon name="saved" size={21} /></Link>
        <Link className="mn-tool mn-bell" href="/activity/" title="Activity" aria-label="Activity" aria-current={isActive(destinations[3]) ? "page" : undefined}><Icon name="activity" size={22} /></Link>
        {session && <InviteHeaderButton />}
        <Link className="mn-post-link" href="/studio/" aria-label="Create a post" aria-current={pathname.startsWith("/studio") ? "page" : undefined}><Icon name="plus" size={20} /><span>Create</span></Link>
        {status === "guest" && !recovering && <Suspense fallback={null}><HeaderSignIn /></Suspense>}
        {account}
      </div>
    </div></header>
    <CuratedSessionBanner />
    <OrganizationSessionBanner />
    {(pathname === "/" || pathname.startsWith("/account")) && <TwoStepReminder />}
    <InstallOffer />
    <PendingActionPrompt />
    <IdentityCheck />
    <main className="mn-main" id="content" tabIndex={-1}><AdminFrame><PasswordCheckNotice /><SignInExpiredNotice />{shop === "off" && isShopPath(pathname) ? <NotFound /> : children}</AdminFrame></main>
    <BottomBar items={mobileItems} isActive={isActive} pathname={pathname} viewer={viewer} staff={canSeeAdmin(session)} shop={shop === "on"} />
  </div>;
}

export function initials(name: string) { return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] ?? "").join("").toUpperCase() || "M"; }
export function Loading({ text = "Loading…" }: { text?: string }) { return <p className="ct-loading" role="status"><span className="ct-loader" aria-hidden="true" />{text}</p>; }
/** Every problem offers a way to get help (M-069), as well as Try again when it can be retried. */
export function Problem({ message, retry }: { message: string; retry?: () => void }) {
  // errorText adds "Reference: <id>" for server errors (M-067); show it on its own line to copy for support.
  const { text, reference } = splitReference(message);
  return <div className="ct-problem" role="alert"><p>{text}</p>{reference && <p className="ct-problem-reference">Reference: <code>{reference}</code></p>}<div className="ct-problem-actions">{isPlanLimit(text) && <Link className="ct-button" href="/plans/">See plans</Link>}{retry && <button type="button" className="ct-button ct-button-soft" onClick={retry}>Try again</button>}<Link className="ct-text-link" href="/help/">Get help</Link></div></div>;
}
export function Empty({ title, children }: { title: string; children: ReactNode }) { return <div className="ct-empty ct-empty-card"><BrandMark /><h2>{title}</h2>{children}</div>; }
