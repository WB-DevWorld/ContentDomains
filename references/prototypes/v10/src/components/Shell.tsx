"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Icon, { BrandMark } from "./Icon";
import "./shell-social.css";
import { useLowData } from "./Media";
import AccountPortrait from "@/features/account/AccountPortrait";
import AccountChooser from "@/features/account/AccountChooser";
import { useMarket } from "@/features/shop/useMarket";
import { officialIn, externalIn } from "@/features/shop/catalog";
import { useActor } from "@/features/account/useActor";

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
type Destination =
  | (typeof destinations)[number]
  | (typeof extraDestinations)[number];

function NavItem({ item, active }: { item: Destination; active: boolean }) {
  return (
    <Link
      href={item.href}
      title={item.label}
      className={`mn-nav-item${active ? " current" : ""}${item.icon === "plus" ? " compose" : ""}`}
      aria-current={active ? "page" : undefined}
    >
      <span className="mn-nav-glyph">
        {item.icon === "home" ? (
          <svg
            aria-hidden="true"
            width="23"
            height="23"
            viewBox="0 0 24 24"
            fill={active ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinejoin="round"
          >
            <path d="M3.2 10.5 12 3.3l8.8 7.2v9.2c0 .7-.6 1.3-1.3 1.3h-4.8v-6.4H9.3V21H4.5c-.7 0-1.3-.6-1.3-1.3z" />
          </svg>
        ) : (
          <Icon name={item.icon} size={23} />
        )}
      </span>
      <span>{item.label}</span>
    </Link>
  );
}

export default function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const actor = useActor();
  const market = useMarket();
  const lowData = useLowData();
  const guest = actor.id === "guest";
  const desktopItems = [
    destinations[0],
    destinations[1],
    extraDestinations[0],
    extraDestinations[1],
  ];
  const accountPath =
    "/account/?next=" +
    encodeURIComponent(pathname === "/account/" ? "/" : pathname);
  const accountIcon = guest ? (
    <Icon name="user" size={21} />
  ) : (
    <AccountPortrait account={actor} size={38} />
  );
  function openAccount(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return;
    event.preventDefault();
    location.assign(
      "/account/?next=" +
        encodeURIComponent(location.pathname + location.search + location.hash),
    );
  }
  const accountLabel = guest
    ? "Choose an account"
    : "Switch account, currently " + actor.name + ", " + actor.kind;
  const showShop = !market || officialIn(market) || externalIn(market);
  const privateRoute = [
    "/studio",
    "/activity",
    "/me",
    "/library",
    "/saved",
  ].includes(pathname.replace(/\/$/, ""));
  const accountMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function closeOutside(e: Event) {
      const menu = accountMenu.current;
      if (menu?.open && !menu.contains(e.target as Node)) menu.open = false;
    }
    function dismiss(e: KeyboardEvent) {
      if (e.key === "Escape" && accountMenu.current?.open) {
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
  const [mobileSearch, setMobileSearch] = useState(false);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function sync() {
      if (accountMenu.current) accountMenu.current.open = false;
      setQuery(
        location.pathname.replace(/\/$/, "") === "/explore"
          ? (new URL(location.href).searchParams.get("q") ?? "")
          : "",
      );
      setMobileSearch(false);
    }
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [pathname]);

  useEffect(() => {
    if (mobileSearch) search.current?.focus();
  }, [mobileSearch]);

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.key === "Escape" && mobileSearch) {
        setMobileSearch(false);
        searchToggle.current?.focus();
        return;
      }
      if (
        e.key !== "/" ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector("dialog[open]")
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest("input, textarea, select, [contenteditable=true]")
      )
        return;
      e.preventDefault();
      const field = document.querySelector<HTMLInputElement>(
        "#matlao-explore-search, #sf-search",
      );
      if (field?.offsetParent) field.focus();
      else if (search.current?.offsetParent) search.current.focus();
      else setMobileSearch(true);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [mobileSearch]);

  function isActive(item: Destination) {
    const path = pathname.replace(/\/$/, "");
    if (item.href === "/") return path === "" || path.startsWith("/look/");
    if (item.href === "/explore/")
      return /^\/(?:explore|domains|collection|collections|maker|makers)(?:\/|$)/.test(
        path,
      );
    return path === item.href.slice(0, -1);
  }
  return (
    <div className="mn-social-shell" data-feed={pathname === "/"}>
      <a className="skip-link" href="#content">
        Skip to content
      </a>
      <header className="mn-masthead">
        <div className="mn-mast-inner" data-search={mobileSearch}>
          <Link href="/" className="mn-brand" aria-label="Matlao home">
            <BrandMark />
            <span>Matlao</span>
          </Link>
          <nav className="mn-desktop-nav" aria-label="Main navigation">
            {desktopItems.map((item) => (
              <NavItem key={item.href} item={item} active={isActive(item)} />
            ))}
          </nav>
          <form
            className="mn-search"
            id="mn-site-search"
            role="search"
            action="/explore/"
            method="get"
          >
            <button aria-label="Submit search" type="submit">
              <Icon name="search" size={18} />
            </button>
            <input
              name="q"
              type="search"
              ref={search}
              aria-label="Search posts and creators"
              placeholder="Search posts and people"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <kbd aria-hidden="true">/</kbd>
            <button
              className="mn-dismiss"
              type="button"
              aria-label="Dismiss search"
              onClick={() => {
                setMobileSearch(false);
                searchToggle.current?.focus();
              }}
            >
              <Icon name="x" size={18} />
            </button>
          </form>
          <div className="mn-mast-actions">
            <button
              className="mn-mobile-search"
              aria-expanded={mobileSearch}
              aria-controls="mn-site-search"
              aria-label={mobileSearch ? "Close search" : "Search"}
              ref={searchToggle}
              type="button"
              onClick={() => setMobileSearch(!mobileSearch)}
            >
              <Icon name={mobileSearch ? "x" : "search"} size={23} />
            </button>
            <Link
              href="/saved/"
              className="mn-tool mn-saved"
              aria-label="Saved posts"
              title="Saved posts"
            >
              <Icon name="saved" size={21} />
            </Link>
            <Link
              className="mn-tool mn-bell"
              href="/activity/"
              title="Activity"
              aria-label="Activity"
              aria-current={isActive(destinations[3]) ? "page" : undefined}
            >
              <Icon name="activity" size={22} />
            </Link>
            <Link
              className="mn-post-link"
              href="/studio/"
              aria-label="Create a post"
              aria-current={pathname.startsWith("/studio") ? "page" : undefined}
            >
              <Icon name="plus" size={20} />
              <span>Create</span>
            </Link>
            <details ref={accountMenu} className="mn-context">
              <summary
                aria-label={
                  guest
                    ? "Account menu, browsing as guest"
                    : "Account menu, " + actor.name + ", " + actor.kind
                }
                title={accountLabel}
              >
                <span className="mn-avatar">{accountIcon}</span>
                <span className="mn-actor-label">
                  {guest ? "Guest" : actor.name}
                </span>
                <Icon name="down" size={17} />
              </summary>
              <div
                className="mn-context-panel"
                onClick={(e) => {
                  if ((e.target as Element).closest("a") && accountMenu.current)
                    accountMenu.current.open = false;
                }}
              >
                <div className="mn-session">
                  <strong>{actor.name}</strong>
                  <small>
                    {guest
                      ? "Browsing as a guest"
                      : actor.kind + " · " + actor.plan}
                  </small>
                </div>
                <a
                  href={accountPath}
                  onClick={openAccount}
                  aria-label={accountLabel}
                >
                  <Icon name="makers" size={19} />
                  {guest ? "Choose an account" : "Switch account"}
                </a>
                <Link href="/me/">
                  <Icon name="user" size={19} />
                  Profile
                </Link>
                <Link href="/library/">
                  <Icon name="collection" size={19} />
                  Media library
                </Link>
                {showShop && (
                  <Link href="/shop/">
                    <Icon name="bag" size={19} />
                    Shop
                  </Link>
                )}
                <Link href="/community/">
                  <Icon name="makers" size={19} />
                  Community
                </Link>
                <Link href="/domains/">
                  <Icon name="grid" size={19} />
                  Fields of inspiration
                </Link>
                <button
                  type="button"
                  role="switch"
                  aria-checked={lowData.enabled}
                  aria-label="Data saver"
                  onClick={() => lowData.change(!lowData.enabled)}
                >
                  <Icon name="leaf" size={20} />
                  Data saver
                  <i aria-hidden="true" />
                </button>
                <small>
                  Private preview · Sample profiles and activity on this device
                </small>
              </div>
            </details>
          </div>
        </div>
      </header>
      <main className="mn-main" id="content" tabIndex={-1}>
        {privateRoute && actor.id === "guest" ? (
          <AccountChooser returnTo={pathname} />
        ) : (
          children
        )}
      </main>
      <nav className="mn-mobile-nav" aria-label="Mobile navigation">
        {destinations.map((item) => (
          <NavItem key={item.href} item={item} active={isActive(item)} />
        ))}
      </nav>
    </div>
  );
}
