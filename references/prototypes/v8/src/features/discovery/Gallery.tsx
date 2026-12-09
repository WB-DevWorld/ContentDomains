"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { useFollow } from "@/features/social/SocialActions";
import { useHiddenPosts } from "@/features/activity/useActivity";
import {
  FeaturedMembers,
  SponsoredResults,
  useSponsoredPostIds,
} from "@/features/membership/DiscoveryBenefits";
import { useCuratedProjection } from "@/features/community/Projection";
import { ShopSearchResults } from "@/features/shop/ShopSearchResults";
import { domains } from "@/features/matlao/policy";
import { useLocalPosts } from "@/features/local-posts/DevicePosts";
import { useMarket } from "@/features/shop/useMarket";
import { getAccount } from "../account/actor";
import { creatorInfo } from "../feed/PostMedia";
import { relatedPool } from "./related-pool";
import LookTiles from "../saved/LookTiles";
import {
  areas,
  categories,
  filterLooks,
  looks,
  makers,
  type Look,
} from "@/data/catalog";

const creatorNames = new Map(
  makers.map((maker) => [creatorInfo(maker.makerSlug).handle, maker.maker]),
);

export function LookGrid({ items }: { items: Look[] }) {
  const { blockedPeers } = useFollow();
  const hidden = useHiddenPosts();
  return <LookTiles cards={relatedPool(items, [], [], blockedPeers, hidden)} />;
}
export function Discover() {
  const [category, setCategory] = useState("All looks");
  const [query, setQuery] = useState("");
  const [draftQuery, setDraftQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const [area, setArea] = useState("");
  const [draftArea, setDraftArea] = useState("");
  const [domain, setDomain] = useState("Hair");
  const [draftDomain, setDraftDomain] = useState("Hair");
  const { blockedPeers } = useFollow();
  const hidden = useHiddenPosts();
  const market = useMarket();
  const searchTerms = query.replace(
    /(^|\s)(@[\w.]+)/gu,
    (_, prefix, handle: string) =>
      prefix + (creatorNames.get(handle.toLowerCase()) ?? handle),
  );
  const promoted = useSponsoredPostIds(searchTerms, category, area, market);
  const curated = useCuratedProjection({
    query: searchTerms,
    style: category,
    area,
    domain,
  });
  const { posts: devicePosts, error: deviceError } = useLocalPosts("feed");
  const availablePosts = devicePosts.filter(
    (p) =>
      p.deviceVisible &&
      !blockedPeers.includes(p.ownerId ?? "personal") &&
      !hidden.includes("device:" + (p.ownerId ?? "personal") + ":" + p.id),
  );
  const localMatches = availablePosts.filter((p) => {
    const searchable = [
      getAccount(p.ownerId ?? "personal").name,
      p.title,
      p.caption,
      p.locality,
      p.collection,
      p.category,
      p.country,
    ]
      .join(" ")
      .toLowerCase();
    return (
      !promoted.includes(p.id) &&
      (!area || p.locality === area) &&
      (category === "All looks" || p.category === category) &&
      searchTerms
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((t) => searchable.includes(t))
    );
  });
  const places = Array.from(
    new Set([
      ...areas,
      ...availablePosts.map((p) => p.locality),
      ...(area ? [area] : []),
    ]),
  ).sort();
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    function sync() {
      const params = new URLSearchParams(location.search);
      const cat = params.get("style") ?? "All looks";
      setCategory(categories.includes(cat) ? cat : "All looks");
      setQuery(params.get("q") ?? "");
      setDraftQuery(params.get("q") ?? "");
      setArea(params.get("area") ?? "");
      setDomain(params.get("domain") === "all" ? "All domains" : "Hair");
    }
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  function update(
    cat: string,
    place: string,
    q: string,
    scope: string = domain,
  ) {
    setCategory(cat);
    setArea(place);
    setQuery(q);
    setDraftQuery(q);
    setDomain(scope);
    const url = new URL(location.href);
    for (const [key, v] of [
      ["style", cat === "All looks" ? "" : cat],
      ["area", place],
      ["q", q],
      ["domain", scope === "All domains" ? "all" : ""],
    ]) {
      if (v) url.searchParams.set(key, v);
      else url.searchParams.delete(key);
    }
    if (url.href !== location.href) history.pushState(null, "", url);
    window.dispatchEvent(new Event("ma-filter"));
  }
  const items = filterLooks(looks, searchTerms, category, area).filter(
    (look) => !promoted.includes(look.slug),
  );
  const cards = relatedPool(
    items,
    localMatches,
    curated.map(({ work }) => work),
    blockedPeers,
    hidden,
  );
  const total = cards.length + promoted.length;
  const filterCount = Number(Boolean(area)) + Number(domain === "All domains");

  function reset() {
    update("All looks", "", "", "Hair");
  }
  return (
    <div className="mx-page">
      <header className="mx-header">
        <h1 id="explore-title">Explore</h1>
        <nav aria-label="Discover more">
          <Link href="/makers/" aria-label="Find creators">
            Creators
          </Link>
          <Link href="/collections/" aria-label="Browse collections">
            Collections
          </Link>
          <Link href="/community/">Community</Link>
          <Link href="/domains/" aria-label="Fields of inspiration">
            <span className="mx-full-domain">Fields of inspiration</span>
            <span className="mx-short-domain">Domains</span>
          </Link>
        </nav>
      </header>
      <section id="explore" aria-labelledby="explore-title">
        <div className="mx-toolbar">
          <form
            role="search"
            aria-label="Explore"
            onSubmit={(event) => {
              event.preventDefault();
              update(category, area, draftQuery.trim());
            }}
          >
            <button type="submit" aria-label="Search looks">
              <Icon name="search" size={20} />
            </button>
            <input
              id="matlao-explore-search"
              type="search"
              name="q"
              ref={search}
              aria-label="Search looks and creators"
              placeholder="Styles, creators or places"
              value={draftQuery}
              onChange={(event) => setDraftQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  update(category, area, "");
                }
              }}
            />
            {(query || draftQuery) && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  update(category, area, "");
                  search.current?.focus();
                }}
              >
                <Icon name="x" size={18} />
              </button>
            )}
          </form>
          <button
            className="mx-filter"
            aria-haspopup="dialog"
            onClick={() => {
              setDraftArea(area);
              setDraftDomain(domain);
              dlg.current?.showModal();
            }}
          >
            <Icon name="filter" size={18} /> Filters
            {filterCount > 0 && <span>{filterCount}</span>}
          </button>
        </div>
        <div
          className="mx-categories"
          role="group"
          aria-label="Filter by hairstyle"
        >
          {categories.map((c) => (
            <button
              key={c}
              aria-pressed={category === c}
              onClick={() => update(c, area, draftQuery.trim())}
            >
              {c}
            </button>
          ))}
        </div>
        {(query || area || category !== "All looks" || filterCount > 0) && (
          <div className="mx-results">
            <span role="status">
              {total} {total === 1 ? "look" : "looks"}
              {category !== "All looks" && " · " + category}
              {query && " matching “" + query + "”"}
              {area && " in " + area}
              {domain === "All domains" && " · All domains"}
            </span>
            <button onClick={reset}>Clear search and filters</button>
          </div>
        )}
        {deviceError && <p role="status">{deviceError}</p>}
        <SponsoredResults
          query={searchTerms}
          category={category}
          area={area}
          country={market}
        />
        <FeaturedMembers area={area} country={market} />
        {cards.length ? (
          <LookTiles cards={cards} />
        ) : total === 0 ? (
          <div className="empty-state">
            <Icon name="search" size={26} />
            <h3>No matching looks</h3>
            <p>Try another style, maker or neighbourhood.</p>
            <button className="solid-control" onClick={reset}>
              Show all looks
            </button>
          </div>
        ) : null}
        {query && <ShopSearchResults query={query} />}
      </section>
      <dialog
        className="ma-dialog"
        ref={dlg}
        aria-labelledby="filter-title"
        onClick={(e) => {
          if (e.target === dlg.current) dlg.current.close();
        }}
      >
        <div className="dialog-pad">
          <button
            className="close-dialog"
            aria-label="Close filters"
            onClick={() => dlg.current?.close()}
          >
            <Icon name="x" />
          </button>
          <h2 id="filter-title">Filter looks</h2>
          <label className="select-label">
            Content domain
            <select
              value={draftDomain}
              onChange={(e) => setDraftDomain(e.target.value)}
            >
              {[...domains, "All domains"].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label className="select-label">
            Where the work was created
            <select
              value={draftArea}
              onChange={(e) => setDraftArea(e.target.value)}
            >
              <option value="">All locations</option>
              {places.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <button
            className="solid-control"
            onClick={() => {
              update(category, draftArea, draftQuery.trim(), draftDomain);
              dlg.current?.close();
            }}
          >
            Apply filters
          </button>
        </div>
      </dialog>
    </div>
  );
}
