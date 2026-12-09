"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { useFollow } from "@/features/social/SocialActions";
import { useHiddenPosts } from "@/features/activity/useActivity";
import {
  SponsoredResults,
  useSponsoredPostIds,
} from "@/features/membership/DiscoveryBenefits";
import {
  CuratedResults,
  useCuratedProjection,
} from "@/features/community/Projection";
import { ShopSearchResults } from "@/features/shop/ShopSearchResults";
import { domains } from "@/features/matlao/policy";
import { DevicePosts, useLocalPosts } from "@/features/local-posts/DevicePosts";
import { useMarket } from "@/features/shop/useMarket";
import Media from "@/components/Media";
import {
  areas,
  categories,
  filterLooks,
  looks,
  type Look,
} from "@/data/catalog";
import { useSaved } from "@/features/saved/save-store";

export function LookGrid({ items }: { items: Look[] }) {
  const saved = useSaved();
  const { blockedPeers } = useFollow();
  const hidden = useHiddenPosts();
  items = items.filter(
    (l) => !blockedPeers.includes(l.makerSlug) && !hidden.includes(l.slug),
  );
  return (
    <>
      {saved.temporary && (
        <p role="status">
          Browser storage is unavailable. Saved looks will last for this visit.
        </p>
      )}
      <div className="look-grid">
        {items.map((look, index) => (
          <article className="look-card" key={look.slug}>
            <div className="look-image">
              <Link
                href={"/look/" + look.slug + "/"}
                aria-label={"Explore " + look.title}
              >
                <Media
                  src={look.image}
                  alt={look.alt}
                  prioritize={index === 0}
                />
              </Link>
              <button
                type="button"
                className={
                  "bookmark" + (saved.ids.includes(look.slug) ? " marked" : "")
                }
                aria-label={
                  (saved.ids.includes(look.slug) ? "Unsave " : "Save ") +
                  look.title
                }
                aria-pressed={saved.ids.includes(look.slug)}
                onClick={() => saved.toggle(look.slug)}
              >
                <Icon
                  name="saved"
                  size={18}
                  fill={saved.ids.includes(look.slug)}
                />
              </button>
              <span className="image-category">{look.category}</span>
            </div>
            <h3>
              <Link href={"/look/" + look.slug + "/"}>{look.title}</Link>
            </h3>
            <div className="look-byline">
              <Link href={"/maker/" + look.makerSlug + "/"}>{look.maker}</Link>
              <span aria-hidden="true">·</span>
              <span>{look.area}</span>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
export function Discover() {
  const [category, setCategory] = useState("All looks");
  const [query, setQuery] = useState("");
  const [area, setArea] = useState("");
  const [draftArea, setDraftArea] = useState("");
  const [domain, setDomain] = useState("Hair");
  const [draftDomain, setDraftDomain] = useState("Hair");
  const { blockedPeers } = useFollow();
  const hidden = useHiddenPosts();
  const market = useMarket();
  const promoted = useSponsoredPostIds(query, category, area, market);
  const curated = useCuratedProjection({
    query,
    style: category,
    area,
    domain,
  });
  const { posts: devicePosts } = useLocalPosts("feed");
  const localMatches = devicePosts.filter((p) => {
    if (
      blockedPeers.includes(p.ownerId ?? "personal") ||
      hidden.includes("device:" + (p.ownerId ?? "personal") + ":" + p.id)
    )
      return false;
    const searchable = [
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
      query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((t) => searchable.includes(t))
    );
  });
  const places = Array.from(
    new Set([...areas, ...devicePosts.map((p) => p.locality)]),
  ).sort();
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    function sync() {
      const params = new URLSearchParams(location.search);
      const cat = params.get("style") ?? "All looks";
      setCategory(categories.includes(cat) ? cat : "All looks");
      setQuery(params.get("q") ?? "");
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
    history.pushState(null, "", url);
    window.dispatchEvent(new Event("ma-filter"));
  }
  const items = filterLooks(looks, query, category, area).filter(
    (l) =>
      !blockedPeers.includes(l.makerSlug) &&
      !hidden.includes(l.slug) &&
      !promoted.includes(l.slug),
  );
  const total =
    items.length + curated.length + localMatches.length + promoted.length;
  return (
    <div className="page-wrap">
      <header className="explore-page-head">
        <h1>Explore</h1>
        <div>
          <Link href="/makers/">Find creators</Link>
          <Link href="/community/">Community</Link>
          <Link href="/collections/">Browse collections</Link>
        </div>
      </header>
      <section className="explore" id="explore" aria-labelledby="explore-title">
        <div className="section-head">
          <div>
            <h2 id="explore-title">Explore looks</h2>
          </div>
          <button
            className="filter-control"
            onClick={() => {
              setDraftArea(area);
              setDraftDomain(domain);
              dlg.current?.showModal();
            }}
          >
            <Icon name="filter" size={17} />
            Filters{area && <span className="filter-count">1</span>}
          </button>
        </div>
        <div className="category-list" aria-label="Filter by hairstyle">
          {categories.map((c) => (
            <button
              key={c}
              className={category === c ? "selected" : ""}
              aria-pressed={category === c}
              onClick={() => update(c, area, query)}
            >
              {c === "All looks" && <Icon name="grid" size={14} />} {c}
            </button>
          ))}
        </div>
        {(query || area) && (
          <div className="results-note">
            <span role="status">
              {total} {total === 1 ? "look" : "looks"}
              {query && " matching “" + query + "”"}
              {area && " in " + area}
            </span>
            <button onClick={() => update("All looks", "", "")}>
              Clear search and filters
            </button>
          </div>
        )}
        <SponsoredResults
          query={query}
          category={category}
          area={area}
          country={market}
        />
        <CuratedResults items={curated} />
        <DevicePosts posts={localMatches} />
        {items.length ? (
          <LookGrid items={items} />
        ) : total === 0 ? (
          <div className="empty-state">
            <Icon name="search" size={26} />
            <h3>No matching looks</h3>
            <p>Try another style, maker or neighbourhood.</p>
            <button
              className="solid-control"
              onClick={() => update("All looks", "", "")}
            >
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
          <p className="eyebrow">Discovery</p>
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
              update(category, draftArea, query, draftDomain);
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
export function Saved() {
  const { ids } = useSaved();
  const items = ids
    .map((id) => looks.find((l) => l.slug === id))
    .filter((v): v is Look => Boolean(v));
  return (
    <div className="page-wrap interior">
      <h1>Saved looks</h1>
      <p className="lede">Your private references on this device.</p>
      {items.length ? (
        <LookGrid items={items} />
      ) : ids.some(
          (id) => id.startsWith("device:") || id.startsWith("editorial:"),
        ) ? null : (
        <div className="empty-state">
          <Icon name="saved" size={30} />
          <h2>No saved posts yet</h2>
          <p>Use the bookmark on a look to keep it for later.</p>
          <Link className="solid-control" href="/">
            Discover looks
          </Link>
        </div>
      )}
    </div>
  );
}
