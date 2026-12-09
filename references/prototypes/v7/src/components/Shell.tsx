"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Icon, { BrandMark } from "./Icon";
import "./shell-social.css";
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

type Destination = (typeof destinations)[number];

function NavItem({ item, active }: { item: Destination; active: boolean }) {
  return (
    <Link
      href={item.href}
      className={`mn-nav-item${active ? " current" : ""}${item.icon === "plus" ? " compose" : ""}`}
      aria-current={active ? "page" : undefined}
    >
      <span className="mn-nav-glyph">
        {item.icon === "home" ? (
          <svg
            aria-hidden="true"
            width="21"
            height="21"
            viewBox="0 0 24 24"
            fill={active ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinejoin="round"
          >
            <path d="M3.2 10.5 12 3.3l8.8 7.2v9.2c0 .7-.6 1.3-1.3 1.3h-4.8v-6.4H9.3V21H4.5c-.7 0-1.3-.6-1.3-1.3z" />
          </svg>
        ) : (
          <Icon name={item.icon} size={21} />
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
  const showShop = !market || officialIn(market) || externalIn(market);
  const privateRoute = [
    "/studio",
    "/activity",
    "/me",
    "/library",
    "/saved",
  ].includes(pathname.replace(/\/$/, ""));
  const [mobileSearch, setMobileSearch] = useState(false);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function sync() {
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
      if (search.current?.offsetParent) search.current.focus();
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
    <div className="mn-social-shell">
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
            {destinations
              .filter((item) =>
                ["/", "/explore/", "/activity/"].includes(item.href),
              )
              .map((item) => (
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
              placeholder="Search posts and creators"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <kbd aria-hidden="true">/</kbd>
          </form>
          <div className="mn-mast-actions">
            {showShop && (
              <Link
                className="mn-shop-icon"
                href="/shop/"
                aria-label="Open shop"
                title="Shop"
              >
                <Icon name="bag" size={20} />
              </Link>
            )}
            <button
              className="mn-mobile-search"
              aria-expanded={mobileSearch}
              aria-controls="mn-site-search"
              aria-label={mobileSearch ? "Close search" : "Search"}
              ref={searchToggle}
              type="button"
              onClick={() => setMobileSearch(!mobileSearch)}
            >
              <Icon name={mobileSearch ? "x" : "search"} size={22} />
            </button>
            <Link href="/studio/" className="mn-post-link">
              <Icon name="plus" size={19} />
              Create post
            </Link>
            <Link
              href={actor.id === "guest" ? "/account/" : "/me/"}
              className="mn-profile-link"
              aria-label={
                actor.id === "guest"
                  ? "Choose an account"
                  : "Your profile, " + actor.name
              }
              title={
                actor.id === "guest"
                  ? "Choose an account"
                  : actor.name + " · " + actor.kind
              }
              aria-current={
                pathname.replace(/\/$/, "") === "/me" ? "page" : undefined
              }
            >
              {actor.id === "guest" ? (
                <Icon name="user" size={20} />
              ) : (
                <span>
                  {actor.name
                    .split(" ")
                    .map((p) => p[0])
                    .slice(0, 2)
                    .join("")}
                </span>
              )}
            </Link>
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
